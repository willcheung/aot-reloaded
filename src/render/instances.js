// A city's instance buffers hold thousands of boards and masonry
// panels. Limit each upload to the changed slots. Coalesce consecutive
// edits even when several simulation ticks pass between rendered frames.
export function moveInstance(mesh, index, matrix) {
  mesh.setMatrixAt(index, matrix);
  const attribute = mesh.instanceMatrix;
  attribute.needsUpdate = true;
  const length = attribute.itemSize;
  const start = index * length;
  const ranges = attribute.updateRanges;
  // Most changes are contiguous. Keep disjoint runs separate and bound
  // the pending list if the mesh is hidden or a camera culls its bounds.
  for (let i = ranges.length - 1; i >= 0; i--) {
    const r = ranges[i];
    const end = r.start + r.count;
    const distant = start > end + 64 || start + length + 64 < r.start;
    if (distant && (i > 0 || ranges.length < 12)) continue;
    r.start = Math.min(r.start, start);
    r.count = Math.max(end, start + length) - r.start;
    return;
  }
  attribute.addUpdateRange(start, length);
}

// Dense particle batches rewrite only the active prefix each frame.
function prefix(attr, count) {
  attr.clearUpdateRanges();
  attr.addUpdateRange(0, count * attr.itemSize);
  attr.needsUpdate = true;
}

export function updateBatch(mesh, extra) {
  prefix(mesh.instanceMatrix, mesh.count);
  if (mesh.instanceColor) prefix(mesh.instanceColor, mesh.count);
  if (extra) prefix(extra, mesh.count);
}
