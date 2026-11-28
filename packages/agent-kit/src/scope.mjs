// Tree scoping + intent-based retrieval over the brand profile.
// Rule: hard-filter by tree branch first (inheritance flows down from "/"), then rank by intent keywords.

export function normalizeTreePath(path) {
  const cleaned = `/${String(path ?? '').trim()}`.replace(/\/+/g, '/').replace(/\/$/, '');
  return cleaned === '' ? '/' : cleaned;
}

export function isInScope(assetPath, selectedPath) {
  const asset = normalizeTreePath(assetPath);
  const selected = normalizeTreePath(selectedPath);
  if (selected === '/' || asset === '/') return true;
  return asset === selected || asset.startsWith(`${selected}/`) || selected.startsWith(`${asset}/`);
}

export function findSubLayer(profile, treePath) {
  const selected = normalizeTreePath(treePath);
  return profile.subLayers
    .filter((s) => {
      const p = normalizeTreePath(s.treePath);
      return p !== '/' && (selected === p || selected.startsWith(`${p}/`));
    })
    .sort((a, b) => b.treePath.length - a.treePath.length)[0];
}

const terms = (text) => String(text).toLowerCase().split(/[^a-z0-9äöüß]+/).filter((t) => t.length >= 3);

function flattenTree(nodes = []) {
  return nodes.flatMap((n) => [n, ...flattenTree(n.children)]);
}

/** Picks the tree branch an intent talks about ("instagram post" -> "/social"); falls back to the default. */
export function resolveTreePath(profile, intent, fallback = '/') {
  const words = new Set(terms(intent));
  const candidates = [
    ...flattenTree(profile.contextTree).filter((n) => n.path !== '/').map((n) => ({ path: n.path, text: `${n.label} ${n.path} ${n.contextHint ?? ''}` })),
    ...profile.subLayers.map((s) => ({ path: s.treePath, text: `${s.name} ${s.contextHint} ${(s.formats ?? []).join(' ')}` })),
  ];
  const scored = candidates
    .map((c) => ({ path: normalizeTreePath(c.path), score: terms(c.text).filter((t) => words.has(t)).length }))
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score || b.path.length - a.path.length);
  return scored[0]?.path ?? normalizeTreePath(fallback);
}

/** Assets of the branch (plus inherited ones), ranked by how well they match the intent. */
export function retrieve(profile, intent, treePath, limit = 5) {
  const words = terms(intent);
  return profile.assets
    .filter((a) => isInScope(a.treePath, treePath))
    .map((asset) => {
      const tags = asset.tags.map((t) => t.toLowerCase());
      const haystack = `${asset.title} ${asset.description} ${asset.contextLabel} ${asset.category} ${asset.format ?? ''}`.toLowerCase();
      const tagHits = words.filter((w) => tags.some((t) => t.includes(w))).length;
      const textHits = words.filter((w) => haystack.includes(w)).length;
      const sameBranch = normalizeTreePath(asset.treePath) !== '/' ? 0.5 : 0;
      return { asset, score: tagHits * 2 + textHits + sameBranch };
    })
    .filter((r) => words.length === 0 || r.score >= 1)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
