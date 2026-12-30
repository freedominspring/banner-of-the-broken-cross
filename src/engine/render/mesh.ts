// CPU-side mesh builder for low-poly world geometry (boxes, slabs). Interleaved: pos3 normal3 color4 mat1.
export class MeshBuilder {
  data: number[] = []; count = 0;
  private v(x: number, y: number, z: number, n: number[], c: number[], m: number) { this.data.push(x, y, z, n[0], n[1], n[2], c[0], c[1], c[2], 1, m); this.count++; }
  quad(a: number[], b: number[], c: number[], d: number[], n: number[], col: number[], m: number) {
    this.v(a[0], a[1], a[2], n, col, m); this.v(b[0], b[1], b[2], n, col, m); this.v(c[0], c[1], c[2], n, col, m);
    this.v(a[0], a[1], a[2], n, col, m); this.v(c[0], c[1], c[2], n, col, m); this.v(d[0], d[1], d[2], n, col, m);
  }
  /** Axis-aligned box. Face flags are [px, nx, py, ny, pz, nz]; vertical materials are [px, nx, pz, nz]. */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number[], m: number, faces = [1, 1, 1, 0, 1, 1], verticalMaterials?: readonly number[]) {
    if (faces[0]) this.quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [1, 0, 0], col, verticalMaterials?.[0] ?? m);
    if (faces[1]) this.quad([x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0], [-1, 0, 0], col, verticalMaterials?.[1] ?? m);
    if (faces[2]) this.quad([x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [0, 1, 0], col, m);
    if (faces[3]) this.quad([x0, y0, z1], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [0, -1, 0], col, m);
    if (faces[4]) this.quad([x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [x0, y0, z1], [0, 0, 1], col, verticalMaterials?.[2] ?? m);
    if (faces[5]) this.quad([x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [0, 0, -1], col, verticalMaterials?.[3] ?? m);
  }
  floor(x0: number, z0: number, x1: number, z1: number, y: number, col: number[], m: number) { this.quad([x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0], [0, 1, 0], col, m); }
  toArray() { return new Float32Array(this.data); }
}
