use std::fs::File;
use std::io::Read;
use std::path::Path;
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use walkdir::{DirEntry, WalkDir};

use crate::frontmatter::{parse_doc_meta, split_frontmatter};
use crate::workspace::migrate::marker_with_migration;
use crate::workspace::WorkspaceMarker;

const PROGRESS_INTERVAL_MS: u64 = 100;
const MAX_FILES: usize = 50_000;
pub const MAX_FILE_BYTES: u64 = 4 * 1024 * 1024;
const PARTIAL_READ_BYTES: usize = 16 * 1024;
const MAX_HEADING_SCAN_LINES: usize = 120;

pub trait ScanProgressSink: Send + Sync {
    fn emit(&self, progress: &ScanProgress);
}

pub struct NoopProgressSink;

impl ScanProgressSink for NoopProgressSink {
    fn emit(&self, _progress: &ScanProgress) {}
}

#[derive(Debug, Serialize, Deserialize)]
pub struct MarkdownFile {
    pub path: String,
    pub name: String,
    #[serde(rename = "relPath")]
    pub rel_path: String,
    pub title: Option<String>,
    pub tags: Vec<String>,
    // Explicit parent doc (slug or workspace-relative path) from frontmatter,
    // letting the tree place a doc under a parent that differs from its folder.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub parent: Option<String>,
    pub modified: Option<u64>,
    pub size: u64,
    // Workspace-relative markdown files this doc links to. Extracted from
    // the same partial read as title/tags, so links beyond the first 16 KiB
    // are not seen. Backs the backlinks pane in the GUI.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub links: Vec<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ScanResult {
    pub root: String,
    pub files: Vec<MarkdownFile>,
    pub truncated: bool,
    // Files the scan could not include: unreadable entries, permission-denied
    // subtrees, symlink loops, and files over MAX_FILE_BYTES. Default keeps
    // cached results from older versions deserializable.
    #[serde(default)]
    pub skipped: usize,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub marker: Option<WorkspaceMarker>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ScanProgress {
    pub root: String,
    #[serde(rename = "currentDir")]
    pub current_dir: String,
    #[serde(rename = "filesFound")]
    pub files_found: u64,
    #[serde(rename = "dirsVisited")]
    pub dirs_visited: u64,
    #[serde(rename = "lastFile")]
    pub last_file: Option<String>,
}

fn extract_first_heading(content: &str) -> Option<String> {
    for line in content.lines().take(MAX_HEADING_SCAN_LINES) {
        let line = line.trim_start();
        if let Some(rest) = line.strip_prefix("# ") {
            return Some(rest.trim().to_string());
        }
    }
    None
}

pub(crate) fn relative_path(root: &Path, path: &Path) -> String {
    path.strip_prefix(root)
        .unwrap_or(path)
        .to_string_lossy()
        .to_string()
}

pub(crate) struct ParsedMeta {
    pub title: Option<String>,
    pub tags: Vec<String>,
    pub parent: Option<String>,
}

pub(crate) fn parse_meta(content: &str) -> ParsedMeta {
    let (fm, _) = split_frontmatter(content);
    let meta = fm.map(parse_doc_meta).unwrap_or_default();
    let title = meta.title.or_else(|| extract_first_heading(content));
    ParsedMeta {
        title,
        tags: meta.tags,
        parent: meta.parent,
    }
}

const SKIP_DIRS: &[&str] = &[
    "node_modules",
    "target",
    ".git",
    ".next",
    "dist",
    "build",
    ".venv",
    "venv",
    ".cache",
    ".turbo",
    ".vercel",
    ".idea",
    ".vscode",
    "Library",
    "Applications",
    "System",
    "Pictures",
    "Movies",
    "Music",
    ".Trash",
    ".npm",
    ".yarn",
    ".pnpm-store",
    ".cargo",
    ".rustup",
    ".bun",
    ".local",
    "Pods",
    ".gradle",
    "DerivedData",
];

fn is_skipped_dir(name: &str) -> bool {
    if name.starts_with('.') {
        return true;
    }
    SKIP_DIRS.contains(&name)
}

/// True when a directory name collides with an entry the scanner prunes;
/// docs placed under such a folder would never appear in the GUI.
pub fn is_reserved_dir_name(name: &str) -> bool {
    SKIP_DIRS.iter().any(|d| d.eq_ignore_ascii_case(name))
}

pub(crate) fn is_markdown(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    lower.ends_with(".md") || lower.ends_with(".markdown") || lower.ends_with(".mdx")
}

fn read_partial(path: &Path) -> std::io::Result<String> {
    let mut file = File::open(path)?;
    let mut buf = vec![0u8; PARTIAL_READ_BYTES];
    let n = file.read(&mut buf)?;
    buf.truncate(n);
    Ok(String::from_utf8_lossy(&buf).into_owned())
}

pub(crate) struct MarkdownWalk {
    pub entries: Vec<DirEntry>,
    pub truncated: bool,
    pub skipped: usize,
}

/// The one traversal every library feature goes through, so the file tree and
/// content search can never disagree about which files a folder contains.
pub(crate) fn collect_markdown_entries(root: &Path, on_dir: impl FnMut(&Path)) -> MarkdownWalk {
    collect_markdown_entries_until(root, on_dir, || false)
}

/// The walk dominates a search on a large tree, so a superseded query has to be
/// able to leave it early rather than only between files.
pub(crate) fn collect_markdown_entries_until(
    root: &Path,
    mut on_dir: impl FnMut(&Path),
    should_stop: impl Fn() -> bool,
) -> MarkdownWalk {
    let mut entries: Vec<DirEntry> = Vec::new();
    let mut truncated = false;
    let mut skipped = 0usize;

    let walker = WalkDir::new(root)
        .follow_links(true)
        .into_iter()
        .filter_entry(|e| {
            if e.depth() == 0 {
                return true;
            }
            let name = e.file_name().to_string_lossy();
            if e.file_type().is_dir() {
                !is_skipped_dir(&name)
            } else {
                !name.starts_with('.')
            }
        });

    for entry in walker {
        if should_stop() {
            break;
        }
        let entry = match entry {
            Ok(e) => e,
            // Permission-denied subtrees and symlink loops arrive as error
            // entries; count them so the GUI can say files were left out.
            Err(_) => {
                skipped += 1;
                continue;
            }
        };
        if entry.file_type().is_dir() {
            on_dir(entry.path());
            continue;
        }

        if !entry.file_type().is_file() {
            continue;
        }

        if !is_markdown(&entry.file_name().to_string_lossy()) {
            continue;
        }

        if let Ok(meta) = entry.metadata() {
            if meta.len() > MAX_FILE_BYTES {
                skipped += 1;
                continue;
            }
        }

        if entries.len() >= MAX_FILES {
            truncated = true;
            break;
        }
        entries.push(entry);
    }

    MarkdownWalk {
        entries,
        truncated,
        skipped,
    }
}

pub fn run_scan(progress: &dyn ScanProgressSink, path: String) -> Result<ScanResult, String> {
    let root_path = Path::new(&path);
    if !root_path.exists() {
        return Err(format!("Path does not exist: {}", path));
    }

    let dirs_visited = Arc::new(AtomicU64::new(0));
    let last_emit = Arc::new(Mutex::new(Instant::now()));

    let walk = collect_markdown_entries(root_path, |dir| {
        dirs_visited.fetch_add(1, Ordering::Relaxed);
        maybe_emit_walk_progress(
            progress,
            &path,
            dir,
            root_path,
            &dirs_visited,
            0,
            None,
            &last_emit,
        );
    });
    let entries = walk.entries;
    let truncated = walk.truncated;
    let skipped = AtomicUsize::new(walk.skipped);

    let total_to_read = entries.len() as u64;
    let files_processed = Arc::new(AtomicU64::new(0));

    let mut files: Vec<MarkdownFile> = entries
        .par_iter()
        .filter_map(|entry| {
            let Ok(metadata) = entry.metadata() else {
                skipped.fetch_add(1, Ordering::Relaxed);
                return None;
            };
            let size = metadata.len();
            let modified = metadata
                .modified()
                .ok()
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_secs());

            let Ok(content) = read_partial(entry.path()) else {
                skipped.fetch_add(1, Ordering::Relaxed);
                return None;
            };
            let meta = parse_meta(&content);

            let rel_path = relative_path(root_path, entry.path());

            let links = crate::links::links_from(&content, &rel_path);

            let count = files_processed.fetch_add(1, Ordering::Relaxed) + 1;
            maybe_emit_read_progress(
                progress,
                &path,
                count,
                total_to_read,
                Some(rel_path.clone()),
                &last_emit,
            );

            Some(MarkdownFile {
                path: entry.path().to_string_lossy().to_string(),
                name: entry
                    .path()
                    .file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .unwrap_or_default(),
                rel_path,
                title: meta.title,
                tags: meta.tags,
                parent: meta.parent,
                modified,
                size,
                links,
            })
        })
        .collect();

    files.sort_by_key(|a| a.rel_path.to_lowercase());

    progress.emit(&ScanProgress {
        root: path.clone(),
        current_dir: ".".to_string(),
        files_found: files.len() as u64,
        dirs_visited: dirs_visited.load(Ordering::Relaxed),
        last_file: None,
    });

    // Best-effort: a broken marker must not stop the GUI from browsing the
    // folder; the MCP path fails loud through resolve_workspace instead.
    let marker = marker_with_migration(root_path).ok().flatten();

    Ok(ScanResult {
        root: root_path.to_string_lossy().to_string(),
        files,
        truncated,
        skipped: skipped.load(Ordering::Relaxed),
        marker,
    })
}

fn should_emit(last_emit: &Mutex<Instant>) -> bool {
    let mut guard = match last_emit.lock() {
        Ok(g) => g,
        Err(_) => return false,
    };
    if guard.elapsed() < Duration::from_millis(PROGRESS_INTERVAL_MS) {
        return false;
    }
    *guard = Instant::now();
    true
}

#[allow(clippy::too_many_arguments)]
fn maybe_emit_walk_progress(
    progress: &dyn ScanProgressSink,
    root: &str,
    current: &Path,
    root_path: &Path,
    dirs_visited: &AtomicU64,
    files_found: u64,
    last_file: Option<String>,
    last_emit: &Mutex<Instant>,
) {
    if !should_emit(last_emit) {
        return;
    }
    let rel = current
        .strip_prefix(root_path)
        .unwrap_or(current)
        .to_string_lossy()
        .to_string();
    progress.emit(&ScanProgress {
        root: root.to_string(),
        current_dir: if rel.is_empty() { ".".into() } else { rel },
        files_found,
        dirs_visited: dirs_visited.load(Ordering::Relaxed),
        last_file,
    });
}

fn maybe_emit_read_progress(
    progress: &dyn ScanProgressSink,
    root: &str,
    files_found: u64,
    total: u64,
    last_file: Option<String>,
    last_emit: &Mutex<Instant>,
) {
    if !should_emit(last_emit) {
        return;
    }
    progress.emit(&ScanProgress {
        root: root.to_string(),
        current_dir: format!("reading {} of {}", files_found, total),
        files_found,
        dirs_visited: 0,
        last_file,
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::workspace::test_dir;

    #[test]
    fn scan_migrates_legacy_manifest_and_reports_marker() {
        let dir = test_dir("scan_migrates");
        std::fs::write(
            dir.join(".docs.yaml"),
            "project:\n  slug: voice\n  name: Vinfra Voice\n  tagline: dropped\n",
        )
        .unwrap();
        std::fs::write(dir.join("readme.md"), "# Hi\n").unwrap();

        let result = run_scan(&NoopProgressSink, dir.to_string_lossy().to_string()).unwrap();
        let marker = result.marker.expect("marker migrated during scan");
        assert_eq!(marker.slug, "voice");
        assert_eq!(marker.name.as_deref(), Some("Vinfra Voice"));
        assert!(dir.join(".docsreader.yaml").is_file());
        assert!(dir.join(".docs.yaml").is_file());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn scan_collects_resolved_relative_links() {
        let dir = test_dir("scan_links");
        std::fs::create_dir_all(dir.join("sub")).unwrap();
        std::fs::write(
            dir.join("sub/source.md"),
            "# Src\nSee [target](../target.md) and [web](https://x.com/a.md).\n",
        )
        .unwrap();
        std::fs::write(dir.join("target.md"), "# Target\n").unwrap();

        let result = run_scan(&NoopProgressSink, dir.to_string_lossy().to_string()).unwrap();
        let source = result
            .files
            .iter()
            .find(|f| f.rel_path.ends_with("source.md"))
            .unwrap();
        assert_eq!(source.links, ["target.md"]);
        let target = result
            .files
            .iter()
            .find(|f| f.rel_path == "target.md")
            .unwrap();
        assert!(target.links.is_empty());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn scan_reads_parent_frontmatter() {
        let dir = test_dir("scan_parent");
        std::fs::write(
            dir.join("child.md"),
            "---\ntitle: Child\nparent: overview.md\n---\n\nBody\n",
        )
        .unwrap();
        std::fs::write(dir.join("overview.md"), "# Overview\n").unwrap();

        let result = run_scan(&NoopProgressSink, dir.to_string_lossy().to_string()).unwrap();
        let child = result
            .files
            .iter()
            .find(|f| f.rel_path == "child.md")
            .unwrap();
        assert_eq!(child.parent.as_deref(), Some("overview.md"));
        let overview = result
            .files
            .iter()
            .find(|f| f.rel_path == "overview.md")
            .unwrap();
        assert_eq!(overview.parent, None);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[cfg(unix)]
    #[test]
    fn scan_includes_symlinked_markdown_files() {
        let dir = test_dir("scan_symlink");
        let outside = test_dir("scan_symlink_target");
        std::fs::write(outside.join("real.md"), "# Linked Doc\n").unwrap();
        std::os::unix::fs::symlink(outside.join("real.md"), dir.join("linked.md")).unwrap();

        let result = run_scan(&NoopProgressSink, dir.to_string_lossy().to_string()).unwrap();
        let linked = result
            .files
            .iter()
            .find(|f| f.rel_path == "linked.md")
            .expect("symlinked markdown appears in results");
        assert_eq!(linked.title.as_deref(), Some("Linked Doc"));
        assert_eq!(result.skipped, 0);
        let _ = std::fs::remove_dir_all(&dir);
        let _ = std::fs::remove_dir_all(&outside);
    }

    #[cfg(unix)]
    #[test]
    fn scan_counts_symlink_loop_as_skipped() {
        let dir = test_dir("scan_loop");
        std::fs::create_dir_all(dir.join("sub")).unwrap();
        std::os::unix::fs::symlink(&dir, dir.join("sub/loop")).unwrap();
        std::fs::write(dir.join("a.md"), "# A\n").unwrap();

        let result = run_scan(&NoopProgressSink, dir.to_string_lossy().to_string()).unwrap();
        assert_eq!(result.files.len(), 1);
        assert_eq!(result.files[0].rel_path, "a.md");
        assert_eq!(result.skipped, 1, "loop error entry is counted");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn scan_counts_oversize_files_as_skipped() {
        let dir = test_dir("scan_oversize");
        std::fs::write(dir.join("ok.md"), "# Ok\n").unwrap();
        std::fs::write(dir.join("big.md"), vec![b'x'; MAX_FILE_BYTES as usize + 1]).unwrap();

        let result = run_scan(&NoopProgressSink, dir.to_string_lossy().to_string()).unwrap();
        assert_eq!(result.files.len(), 1);
        assert_eq!(result.files[0].rel_path, "ok.md");
        assert_eq!(result.skipped, 1);
        assert!(!result.truncated);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
