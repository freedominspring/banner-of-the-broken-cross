// GLSL ES 3.0 shaders for the Lothen Engine WebGL2 backend.
export const MAX_LIGHTS = 16;
const LIGHTING = /* glsl */ `
uniform vec4 uLightPos[${MAX_LIGHTS}];   // xyz, radius
uniform vec4 uLightCol[${MAX_LIGHTS}];   // rgb, intensity
uniform int uLightCount;
uniform vec3 uSunDir; uniform vec3 uSunCol; uniform vec3 uSkyCol; uniform vec3 uGroundCol;
uniform vec3 uFogCol; uniform float uFogDensity; uniform float uFogHeight; uniform vec3 uEye;
uniform float uLibraryWorld;
vec3 shade(vec3 albedo, vec3 n, vec3 p) {
  float hemi = n.y * 0.5 + 0.5;
  vec3 c = albedo * mix(uGroundCol, uSkyCol, hemi);
  float sd = max(dot(n, -uSunDir), 0.0) * 0.5 + 0.5; c += albedo * uSunCol * sd * sd * 0.6;
  for (int i = 0; i < ${MAX_LIGHTS}; i++) {
    if (i >= uLightCount) break;
    vec3 L = uLightPos[i].xyz - p; float r = uLightPos[i].w;
    // Outside this lamp's radius the old attenuation was exactly zero.
    // Skip square roots/normalization and colour work for distant fragments.
    if (dot(L, L) >= r * r) continue;
    float d = length(L);
    float att = clamp(1.0 - d / r, 0.0, 1.0); att *= att;
    float ndl = max(dot(n, L / max(d, 1e-3)), 0.0) * 0.75 + 0.25;
    c += albedo * uLightCol[i].rgb * uLightCol[i].a * att * ndl;
  }
  return c;
}
// fog colour depends on view elevation: the Library's tops vanish into darkness overhead and the stacks fall
// into a colder, blacker abyss below; horizontally the far towers dissolve into the haze of the cold current
vec3 fogColor(vec3 p) {
  vec3 dir = normalize(p - uEye);
  if (uLibraryWorld < 0.5) return mix(uFogCol, uSkyCol, smoothstep(0.0, 0.8, dir.y));
  vec3 c = mix(uFogCol, uFogCol * 0.32, smoothstep(0.12, 0.75, dir.y));
  return mix(c, vec3(0.012, 0.016, 0.03), smoothstep(-0.08, -0.6, dir.y));
}
vec3 fog(vec3 c, vec3 p) {
  float d = length(p - uEye);
  float f = 1.0 - exp(-pow(d * uFogDensity, 1.4));
  float h = clamp((p.y - 0.0) / max(uFogHeight, 0.01), 0.0, 1.0);
  f = clamp(f + (1.0 - h) * 0.06 * clamp(d / 30.0, 0.0, 1.0), 0.0, 1.0);
  // height darkening independent of distance, so even nearby stacks vanish upward and downward
  float up = smoothstep(14.0, 80.0, p.y); float down = smoothstep(-2.0, -120.0, p.y);
  if (uLibraryWorld > 0.5) { c *= 1.0 - up * 0.85; c = mix(c, vec3(0.012, 0.016, 0.03), down * 0.9); }
  return mix(c, fogColor(p), f);
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
`;
export const WORLD_VS = /* glsl */ `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; layout(location=2) in vec4 aColor; layout(location=3) in float aMat;
uniform mat4 uViewProj; uniform float uTime; out vec3 vPos; out vec3 vNormal; out vec4 vColor; flat out int vMat;
float stormWave(vec2 p) {
  float farSwell = clamp((length(vec2(p.x * 1.3, p.y - 35.0)) - 70.0) / 130.0, 0.0, 1.0);
  return (sin(p.x * 0.08 + p.y * 0.065 - uTime * 1.1) * 1.3 + sin(p.y * 0.15 - uTime * 1.5) * 0.7 + sin(p.x * 0.25 - p.y * 0.13 + uTime * 0.8) * 0.35) * (1.0 + farSwell * 4.0);
}
void main() {
  vPos = aPos; vNormal = aNormal; vColor = aColor; vMat = int(aMat + 0.5);
  if (vMat == 15) {
    vPos.y = stormWave(aPos.xz);
    vNormal = normalize(vec3((stormWave(aPos.xz - vec2(0.1, 0.0)) - stormWave(aPos.xz + vec2(0.1, 0.0))) / 0.2, 1.0, (stormWave(aPos.xz - vec2(0.0, 0.1)) - stormWave(aPos.xz + vec2(0.0, 0.1))) / 0.2));
  }
  gl_Position = uViewProj * vec4(vPos, 1.0);
}`;
export const MODEL_VS = /* glsl */ `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal;
layout(location=2) in vec4 aColor; layout(location=3) in uvec4 aJoints;
layout(location=4) in vec4 aWeights; layout(location=5) in vec3 aSurface;
layout(location=6) in vec2 aUV;
uniform mat4 uViewProj; uniform mat4 uModel; uniform mat4 uBones[48];
out vec3 vPos; out vec3 vNormal; out vec4 vColor; out vec3 vSurface; out vec3 vLocal; out vec2 vUV;
void main() {
  mat4 skin = uBones[aJoints.x]*aWeights.x + uBones[aJoints.y]*aWeights.y + uBones[aJoints.z]*aWeights.z + uBones[aJoints.w]*aWeights.w;
  vec4 p = uModel * skin * vec4(aPos,1.0);
  vPos=p.xyz; vNormal=normalize(mat3(uModel)*mat3(skin)*aNormal); vLocal=aPos;
  vColor=aColor; vSurface=aSurface; vUV=aUV; gl_Position=uViewProj*p;
}`;
export const MODEL_FS = /* glsl */ `#version 300 es
precision highp float;
in vec3 vPos; in vec3 vNormal; in vec4 vColor; in vec3 vSurface; in vec3 vLocal; in vec2 vUV;
uniform vec4 uTint; uniform float uFlash; uniform float uEmissive; uniform bool uUnarmed;
uniform sampler2D uModelAtlas; uniform bool uTextured;
out vec4 outColor;
${LIGHTING}
void main() {
  if(uUnarmed && vColor.a<0.3) discard;
  float dither=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);
  if(uTint.a<dither) discard;
  vec3 n=normalize(vNormal); if(!gl_FrontFacing) n=-n;
  vec3 eye=normalize(uEye-vPos); vec3 base=vColor.rgb*uTint.rgb;
  if(uTextured && vUV.x>=0.0) {
    vec4 texel=texture(uModelAtlas,vUV); if(texel.a<0.42) discard; base*=texel.rgb;
    // Subtle material relief from the authored texture, not noisy plastic.
    // Skin/hair use less relief than stitched cloth, fur, scales and iron.
    float h=dot(texel.rgb,vec3(.299,.587,.114));
    vec3 dx=dFdx(vPos),dy=dFdy(vPos),rx=cross(dy,n),ry=cross(n,dx);
    float det=dot(dx,rx);
    if(abs(det)>0.0000001) {
      float strength=(vUV.x>=.5 && vUV.y>=.5) || vUV.y<.25 ? .002 : .008;
      vec3 relief=(rx*dFdx(h)+ry*dFdy(h))*strength/det;
      n=normalize(n-relief/max(1.0,length(relief)*4.0));
    }
  }
  else if(vColor.a>0.95) base*=0.96+0.04*sin(vLocal.x*210.0)*sin(vLocal.y*210.0);
  vec3 c=shade(base,n,vPos)+base*(0.14+uEmissive+vSurface.z);
  vec3 halfDir=normalize(eye+normalize(vec3(-0.4,1.0,0.6)));
  float spec=pow(max(0.0,dot(n,halfDir)),mix(70.0,12.0,vSurface.x));
  c+=mix(vec3(0.14),base,vSurface.y)*spec*(0.15+vSurface.y*0.7);
  c+=base*pow(1.0-max(0.0,dot(n,eye)),3.0)*0.2;
  c=mix(c,vec3(1.0),clamp(uFlash,0.0,0.85));
  outColor=vec4(fog(c,vPos),1.0);
}`;
export const ROOM_WALL_ATLAS = {
  firstMaterial: 64, columns: 12, rows: 9,
  tile: 128, padding: 16, cell: 160, width: 1920, height: 1440, maxMip: 4,
} as const;

export const WORLD_FS = /* glsl */ `#version 300 es
precision highp float;
in vec3 vPos; in vec3 vNormal; in vec4 vColor; flat in int vMat; out vec4 outColor; uniform float uTime; uniform float uSceneryDetail;
#ifdef ROOM_WALL_ATLAS_ENABLED
uniform sampler2D uRoomWallAtlas;
uniform bool uRoomWallAtlasReady;
#endif
${LIGHTING}
vec2 faceUV(vec3 p, vec3 n) { vec3 a = abs(n); return a.y > 0.5 ? p.xz : (a.x > 0.5 ? p.zy : p.xy); }
void main() {
  vec3 n = normalize(vNormal); vec2 uv = faceUV(vPos, n); vec3 base = vColor.rgb; vec3 alb = base; float emis = 0.0;
  int mat = vMat;
#ifdef ROOM_WALL_ATLAS_ENABLED
  int slot = (vMat & 255) - ${ROOM_WALL_ATLAS.firstMaterial};
  bool roomWall = slot >= 0 && slot < ${ROOM_WALL_ATLAS.columns * ROOM_WALL_ATLAS.rows};
  if (roomWall) mat = vMat >> 8;
  // Differentiate continuous UVs before mirrored repetition, including when
  // one pixel straddles a seam. The matching gutters protect the atlas cells.
  vec2 tileUV = uv * vec2(0.3125, -0.3125);
  vec2 atlasSize = vec2(${ROOM_WALL_ATLAS.width}.0, ${ROOM_WALL_ATLAS.height}.0);
  vec2 tileScale = vec2(${ROOM_WALL_ATLAS.tile}.0) / atlasSize;
  vec2 du = dFdx(tileUV) * tileScale, dv = dFdy(tileUV) * tileScale;
  if (roomWall && uRoomWallAtlasReady) {
    ivec2 cell = ivec2(slot % ${ROOM_WALL_ATLAS.columns}, slot / ${ROOM_WALL_ATLAS.columns});
    vec2 origin = (vec2(cell) * ${ROOM_WALL_ATLAS.cell}.0 + ${ROOM_WALL_ATLAS.padding}.0) / atlasSize;
    vec2 cycle = mod(tileUV, 2.0), mirrored = 1.0 - abs(cycle - 1.0);
    vec2 direction = 1.0 - 2.0 * step(1.0, cycle);
    vec3 surface = textureGrad(uRoomWallAtlas, origin + mirrored * tileScale, du * direction, dv * direction).rgb;
    alb = mix(base, surface, 0.90);
  } else
#endif
  if(uSceneryDetail<.5) {
    // Keep recognisable shelves, grout and essential emissive/water materials,
    // but omit multi-octave procedural noise and microdetail on slow GPUs.
    if(mat==0 || mat==7) { vec2 g=fract(uv/(mat==7?3.0:2.0));alb=mix(base,base*.35,step(.96,max(g.x,g.y))); }
    else if(mat==1) { vec2 b=uv/vec2(1.4,.7);b.x+=.5*mod(floor(b.y),2.0);vec2 g=fract(b);alb=mix(base,base*.3,step(.94,max(g.x,g.y))); }
    else if(mat==3) { float spine=mod(floor(uv.x/.13),4.0);alb=spine<1.0?vec3(.35,.12,.08):spine<2.0?vec3(.12,.2,.3):spine<3.0?vec3(.42,.33,.15):vec3(.1,.22,.12);alb=mix(alb,vec3(.3,.19,.1),step(.88,fract(uv.y/.5)));if(abs(n.y)>.5)alb=vec3(.3,.19,.1); }
    else if(mat==8 || mat==15) { alb=base*(.8+.12*sin(uv.y+uTime));emis=.12; }
    else if(mat==9 || mat==18)emis=1.0;
    else if(mat==10) { outColor=vec4(fogColor(vPos),1.0);return; }
  } else if (mat == 0) { // floor tiles
    vec2 g = fract(uv / 2.0); float grout = step(0.96, max(g.x, g.y)); vec2 id = floor(uv / 2.0);
    alb = base * (0.8 + 0.25 * hash(id)) * (0.85 + 0.15 * noise(uv * 3.0)); alb = mix(alb, base * 0.35, grout);
  } else if (mat == 1) { // stone blocks
    vec2 b = uv / vec2(1.4, 0.7); b.x += 0.5 * step(1.0, mod(floor(b.y), 2.0)); vec2 g = fract(b);
    float m = step(0.94, max(g.x, g.y * 1.0)); alb = base * (0.75 + 0.3 * hash(floor(b))) * (0.8 + 0.2 * noise(uv * 4.0)); alb = mix(alb, base * 0.3, m);
  } else if (mat == 2) { // wood
    float s = sin((uv.x + noise(uv * vec2(0.5, 4.0)) * 1.5) * 18.0) * 0.5 + 0.5; alb = base * (0.75 + 0.3 * s);
  } else if (mat == 3) { // books: spines + shelf boards
    float row = floor(uv.y / 0.5); float shelf = step(0.88, fract(uv.y / 0.5));
    float spine = floor(uv.x / 0.11 + hash(vec2(row, 3.0)) * 10.0); float h = hash(vec2(spine, row));
    vec3 bc = mix(vec3(0.35, 0.12, 0.08), vec3(0.12, 0.2, 0.3), step(0.5, h)); bc = mix(bc, vec3(0.42, 0.33, 0.15), step(0.8, h)); bc = mix(bc, vec3(0.1, 0.22, 0.12), step(0.92, h));
    float top = step(0.55 + 0.35 * hash(vec2(spine, row + 7.0)), fract(uv.y / 0.5) / 0.88);
    alb = mix(bc * (0.7 + 0.5 * hash(vec2(spine * 1.3, row))), vec3(0.06, 0.04, 0.03), top);
    alb = mix(alb, vec3(0.32, 0.2, 0.1), shelf); if (abs(n.y) > 0.5) alb = vec3(0.3, 0.19, 0.1);
    float gold = step(0.97, hash(vec2(spine, row + 2.0))) * step(0.4, fract(uv.y / 0.5)) * step(fract(uv.y / 0.5), 0.45); alb += gold * vec3(0.5, 0.4, 0.1);
    // distance LOD: once a spine is smaller than a pixel, fade to a mottled average (an impostor that cannot shimmer)
    float lod = clamp(max(fwidth(uv.x) / 0.11, fwidth(uv.y) / 0.5) * 1.5 - 0.5, 0.0, 1.0);
    vec3 far = vec3(0.19, 0.12, 0.085) * (0.75 + 0.5 * hash(floor(uv / vec2(5.0, 3.0)))); far *= 0.8 + 0.2 * step(0.5, fract(uv.y / 3.0));
    alb = mix(alb, far, lod);
  } else if (mat == 4) { alb = base * (0.7 + 0.5 * noise(uv * 6.0)) + vec3(0.08, 0.05, 0.0) * pow(noise(uv * 1.5), 3.0) * 4.0;
  } else if (mat == 5) { alb = base * (0.8 + 0.2 * sin(uv.x * 40.0) * sin(uv.y * 40.0));
  } else if (mat == 6) { // charred, ember cracks
    alb = base * (0.5 + 0.5 * noise(uv * 3.0));
  } else if (mat == 7) { // marble
    float v = sin(uv.x * 2.0 + noise(uv * 2.0) * 6.0); alb = base * (0.85 + 0.15 * v);
    vec2 g = fract(uv / 3.0); alb = mix(alb, base * 0.5, step(0.97, max(g.x, g.y)));
  } else if (mat == 8) { // still water like polished glass
    float r = noise(uv * 2.0 + uTime * 0.2) * 0.5 + noise(uv * 5.0 - uTime * 0.3) * 0.5; alb = base * (0.6 + 0.4 * r); emis = 0.15;
  } else if (mat == 15) {
    float ripples = noise(uv * 0.6 + vec2(uTime * 0.15, -uTime * 0.4));
    float foam = smoothstep(0.62, 0.9, ripples) * smoothstep(0.25, 1.4, vPos.y);
    alb = mix(base * (0.8 + 0.5 * ripples), vec3(0.65, 0.79, 0.82), foam * 0.7);
    vec3 eye = normalize(uEye - vPos);
    alb += vec3(0.18, 0.29, 0.4) * pow(1.0 - max(0.0, dot(eye, n)), 3.0); emis = 0.12;
  } else if (mat == 16) {
    vec2 scales = uv * 1.6; scales.x += mod(floor(scales.y), 2.0) * 0.5;
    float ridge = smoothstep(0.33, 0.47, length(fract(scales) - 0.5));
    alb = base * (0.7 + 0.3 * noise(uv * 2.0)) + ridge * vec3(0.1, 0.15, 0.14);
  } else if (mat == 17) {
    alb = base * (0.4 + 0.8 * noise(uv * 0.025 + uTime * 0.008)); emis = 0.12;
  } else if (mat == 18) { float pulse = 0.6 + 0.4 * sin(uTime * 3.0); alb = vec3(base.rg * pulse, base.b); emis = 1.0;
  } else if (mat == 9) { emis = 1.0;
  } else if (mat == 10) { outColor = vec4(fogColor(vPos), 1.0); return; } // enclosing void shell
  else if (mat == 11) { // meadow, olive leaves: no tile grout or metallic sheen
    alb = base * (0.82 + 0.25 * noise(uv * 2.7) + 0.08 * noise(uv * 13.0));
  } else if (mat == 12) { // worn plaster, linen and paper
    alb = base * (0.85 + 0.15 * noise(uv * 5.0));
  } else if (mat == 13) { // dirt, soot and gravel, not glowing burned books
    alb = base * (0.72 + 0.25 * noise(uv * 4.0) + 0.1 * hash(floor(uv * 22.0)));
  } else if (mat == 14) { // overlapping slate shingles
    vec2 sh = uv / vec2(0.6, 0.38); sh.x += mod(floor(sh.y), 2.0) * 0.5;
    alb = base * (0.75 + 0.3 * hash(floor(sh))) * mix(0.55, 1.0, step(0.04, min(fract(sh.x), fract(sh.y))));
  }
  if (mat == 6 && uSceneryDetail >= 0.5) {
    float emb = smoothstep(0.55, 0.75, noise(uv * 0.35 + 3.1));
    float ember = smoothstep(0.86, 0.95, noise(uv * 2.6 + uTime * 0.04)) * emb;
    emis = uLibraryWorld > 0.5 ? ember * (0.45 + 0.35 * sin(uTime * 2.0 + uv.x)) : 0.0;
    alb = alb * 0.8 + vec3(1.0, 0.35, 0.05) * emis;
  }
  vec3 c = shade(alb, n, vPos) + alb * emis * 0.8;
  // the Library beyond the point lights: stacks outside the arena, the drop below the decks and the heights above
  // are lit by their own lantern galleries, so they read as warm bands of light receding into the haze
  bool distantLibrarySurface = uLibraryWorld > 0.5 && (mat == 3 || mat == 2 || mat == 6);
#ifdef ROOM_WALL_ATLAS_ENABLED
  distantLibrarySurface = distantLibrarySurface && !(roomWall && uRoomWallAtlasReady);
#endif
  if (distantLibrarySurface) {
    vec2 o = max(vec2(-52.0, -32.0) - vPos.xz, vPos.xz - vec2(56.0, 76.0)); float outside = max(o.x, o.y);
    float m = max(smoothstep(2.0, 24.0, outside), max(smoothstep(-4.0, -16.0, vPos.y), smoothstep(18.0, 40.0, vPos.y) * 0.8));
    float cell = hash(floor(vPos.xz / 13.0)); float ly = fract(vPos.y / 15.0 + 0.37 * cell);
    float band = exp(-pow((ly - 0.12) * 8.0, 2.0)) * (0.55 + 0.45 * step(0.35, hash(floor(vPos.xz / 5.0) + floor(vPos.y / 15.0))));
    c += m * alb * (vec3(0.22, 0.2, 0.22) + vec3(1.0, 0.62, 0.3) * band * 2.2);
  }
  // vertex AO-ish darkening near the floor on walls
  if (abs(n.y) < 0.5) c *= 0.55 + 0.45 * clamp(vPos.y / 1.5, 0.0, 1.0);
  vec3 fc = fog(c, vPos); if (mat == 9 || mat == 18) fc = mix(fc, c, 0.5); // lanterns pierce the haze
  outColor = vec4(fc, 1.0);
}`;
export const WORLD_ROOM_WALL_FS = WORLD_FS.replace('#version 300 es', '#version 300 es\n#define ROOM_WALL_ATLAS_ENABLED');
// The atlas size and authored UV rectangle are constant across a sprite.
// Compute the safe texel centers per vertex and pass them without interpolation.
export const SPRITE_TEXTURE_UNITS = 4;
export const SPRITE_TEXTURES = /* glsl */ `
uniform lowp sampler2D uTex;
uniform lowp sampler2D uTex1;
uniform lowp sampler2D uTex2;
uniform lowp sampler2D uTex3;
vec2 spriteAtlasSize(int slot) {
  if (slot == 1) return vec2(textureSize(uTex1, 0));
  if (slot == 2) return vec2(textureSize(uTex2, 0));
  if (slot == 3) return vec2(textureSize(uTex3, 0));
  return vec2(textureSize(uTex, 0));
}
`;
export const SPRITE_ATLAS_BOUNDS = /* glsl */ `
vec4 spriteAtlasBounds(vec4 uv, vec2 size) {
  vec2 lower = min(uv.xy, uv.zw), upper = max(uv.xy, uv.zw);
  vec2 centre = (lower + upper) * 0.5;
  vec2 lo = (ceil(lower * size - 0.5) + 0.5) / size;
  vec2 hi = (floor(upper * size - 0.5) + 0.5) / size;
  return vec4(min(lo, centre), max(hi, centre));
}
`;
export const SPRITE_VS = /* glsl */ `#version 300 es
layout(location=0) in vec2 aCorner;           // (-0.5..0.5, 0..1)
layout(location=1) in vec4 iPosW;             // xyz, width
layout(location=2) in vec4 iUV;               // u0 v0 u1 v1
layout(location=3) in vec4 iTint;             // rgba
layout(location=4) in vec4 iMisc;             // height, flash, pivotY, emissive
layout(location=5) in vec4 iExtra;            // pivotX, rotation, texture slot, reserved
uniform mat4 uViewProj; uniform vec3 uCamRight;
out vec2 vUV; out vec4 vTint; out float vFlash; out vec3 vPos; out float vEmis; flat out vec4 vBounds; flat out highp int vTextureSlot;
${SPRITE_TEXTURES}
${SPRITE_ATLAS_BOUNDS}
void main() {
  float w = iPosW.w, h = iMisc.x; vec3 right = normalize(vec3(uCamRight.x, 0.0, uCamRight.z));
  vec3 p = iPosW.xyz + right * (aCorner.x + 0.5 - iExtra.x) * w + vec3(0.0, (aCorner.y - (1.0 - iMisc.z)) * h, 0.0); // pivots measured from the frame top/left
  vPos = p; vUV = mix(iUV.xy, iUV.zw, vec2(aCorner.x + 0.5, 1.0 - aCorner.y)); vTint = iTint; vFlash = iMisc.y; vEmis = iMisc.w;
  vTextureSlot = int(iExtra.z);
  vBounds = spriteAtlasBounds(iUV, spriteAtlasSize(vTextureSlot));
  gl_Position = uViewProj * vec4(p, 1.0);
}`;
export const SPRITE_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUV; in vec4 vTint; in float vFlash; in vec3 vPos; in float vEmis; flat in vec4 vBounds; flat in highp int vTextureSlot; out vec4 outColor; uniform vec3 uCamFwd;
${SPRITE_TEXTURES}
${LIGHTING}
vec4 sampleSpriteAtlas(vec2 uv) {
  // Compute filtering gradients before taking the branch for this instance.
  vec2 dx = dFdx(uv), dy = dFdy(uv);
  if (vTextureSlot == 1) return textureGrad(uTex1, uv, dx, dy);
  if (vTextureSlot == 2) return textureGrad(uTex2, uv, dx, dy);
  if (vTextureSlot == 3) return textureGrad(uTex3, uv, dx, dy);
  return textureGrad(uTex, uv, dx, dy);
}
void main() {
  // Clamp to texel centres INSIDE this actual pose, including fractional/tight
  // rectangles and flipped UVs. Lower atlases must not sample a neighbouring
  // direction/animation at their edges; never erase authored alpha to fix it.
  vec4 t = sampleSpriteAtlas(clamp(vUV, vBounds.xy, vBounds.zw));
  // Clean painted cutouts: faint matte residue must not become black speckles.
  // Dither character concealment/fade only, not the source image's soft fringe.
  if (t.a < 0.42) discard;
  if (vTint.a < 1.0) {
    float dither = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
    if (vTint.a <= dither) discard;
  }
  vec3 alb = t.rgb * vTint.rgb; vec3 n = normalize(-vec3(uCamFwd.x, -0.4, uCamFwd.z));
  vec3 c = shade(alb, n, vPos) + alb * vEmis;
  c = mix(c, vec3(1.0), vFlash);
  outColor = vec4(fog(c, vPos), 1.0);
}`;
// Spell sheets use continuous alpha, not the actors' cutout/dither shader.
// Full camera-facing quads stay legible from both co-op cameras and stair views.
export const SPELL_VS = /* glsl */ `#version 300 es
layout(location=0) in vec2 aCorner;
layout(location=1) in vec4 iPosW;
layout(location=2) in vec4 iUV;
layout(location=3) in vec4 iTint;
layout(location=4) in vec4 iMisc;
layout(location=5) in vec4 iExtra;
uniform mat4 uViewProj; uniform vec3 uCamRight; uniform vec3 uCamUp;
out vec2 vUV; out vec4 vTint; out vec3 vPos;
void main() {
  vec2 q = vec2(aCorner.x, aCorner.y - .5);
  float c = cos(iExtra.y), s = sin(iExtra.y);
  q = mat2(c,s,-s,c) * q;
  vPos = iPosW.xyz + uCamRight * q.x * iPosW.w + uCamUp * q.y * iMisc.x;
  vUV = mix(iUV.xy,iUV.zw,vec2(aCorner.x+.5,1.0-aCorner.y)); vTint=iTint;
  gl_Position=uViewProj*vec4(vPos,1.0);
}`;
export const SPELL_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUV; in vec4 vTint; in vec3 vPos; out vec4 outColor; uniform sampler2D uTex;
${LIGHTING}
void main() {
  vec4 t=texture(uTex,vUV); float a=t.a*vTint.a;
  if(a<.008) discard;
  vec3 c=fog(t.rgb*vTint.rgb*1.15,vPos);
  outColor=vec4(c*a,a);
}`;
export const PARTICLE_VS = /* glsl */ `#version 300 es
layout(location=0) in vec2 aCorner;
layout(location=1) in vec4 iPos;    // xyz size
layout(location=2) in vec4 iColor;  // rgba
layout(location=3) in vec4 iDir;    // stretch dir xyz, stretch amount (0 = round)
uniform mat4 uViewProj; uniform vec3 uCamRight; uniform vec3 uCamUp; uniform vec3 uEye;
out vec2 vC; out vec4 vColor;
void main() {
  vec3 p;
  if (iDir.w > 0.0) { // streak: quad along dir, facing camera
    vec3 d = normalize(iDir.xyz); vec3 toEye = normalize(uEye - iPos.xyz); vec3 side = cross(d, toEye); float sl = length(side); side = sl > 0.0001 ? side / sl : uCamRight;
    p = iPos.xyz + d * (aCorner.y - 0.5) * iDir.w + side * aCorner.x * iPos.w;
  } else p = iPos.xyz + uCamRight * aCorner.x * iPos.w + uCamUp * (aCorner.y - 0.5) * iPos.w;
  vC = vec2(aCorner.x * 2.0, (aCorner.y - 0.5) * 2.0); vColor = iColor; gl_Position = uViewProj * vec4(p, 1.0);
}`;
export const PARTICLE_FS = /* glsl */ `#version 300 es
precision highp float; in vec2 vC; in vec4 vColor; out vec4 outColor;
uniform vec3 uFogCol; uniform float uFogDensity;
void main() { float d = length(vC); float a = smoothstep(1.0, 0.2, d) * vColor.a; if (a < 0.01) discard; outColor = vec4(vColor.rgb * a, a); }`;
export const DECAL_VS = /* glsl */ `#version 300 es
layout(location=0) in vec2 aCorner;
layout(location=1) in vec4 iPos;   // x y z radius
layout(location=2) in vec4 iColor;
layout(location=3) in vec4 iParam; // type, progress, yaw, length
uniform mat4 uViewProj; out vec2 vL; out vec4 vColor; out vec4 vParam;
void main() {
  float r = iPos.w; float c = cos(iParam.z), s = sin(iParam.z);
  vec2 l = vec2(aCorner.x * 2.0, (aCorner.y - 0.5) * 2.0); vec2 sc = vec2(r, iParam.x > 3.5 && iParam.x < 4.5 ? iParam.w * 0.5 : r);
  vec2 q = l * sc; vec2 w = vec2(q.x * c + q.y * s, -q.x * s + q.y * c);
  vL = l; vColor = iColor; vParam = iParam; gl_Position = uViewProj * vec4(iPos.x + w.x, iPos.y, iPos.z + w.y, 1.0);
}`;
export const DECAL_FS = /* glsl */ `#version 300 es
precision highp float; in vec2 vL; in vec4 vColor; in vec4 vParam; out vec4 outColor; uniform float uTime;
void main() {
  float d = length(vL); float a = 0.0; int type = int(vParam.x + 0.5);
  if (type == 0) a = smoothstep(1.0, 0.0, d) * 0.6;                      // blob shadow
  else if (type == 1) { a = smoothstep(0.08, 0.0, abs(d - 0.92)) + step(d, vParam.y) * 0.35 * step(d, 1.0); } // telegraph ring filling
  else if (type == 2) { a = (smoothstep(0.06, 0.0, abs(d - 0.95)) * 0.9 + 0.12) * step(d, 1.0) * (0.7 + 0.3 * sin(uTime * 4.0 + d * 10.0)); } // magic circle
  else if (type == 3) { float n = fract(sin(dot(floor(vL * 6.0 + uTime * 2.0), vec2(12.9, 78.2))) * 437.5); a = step(d, 1.0) * (0.25 + 0.5 * n) * smoothstep(1.0, 0.6, d); } // fire
  else if (type == 4) { a = smoothstep(1.0, 0.0, abs(vL.x)) * (0.6 + 0.4 * sin(uTime * 6.0 + vL.y * 8.0)); } // road line
  else if (type == 5) { a = smoothstep(0.1, 0.0, abs(d - 0.9)) * step(d, 1.0); } // lock target ring
  else if (type >= 6) { // splat (6) / scorch (7): lumpy blob from angular noise
    float ang = atan(vL.y, vL.x); float seed = vParam.y * 17.0 + vParam.z * 3.0;
    float edge = 0.62 + 0.18 * sin(ang * 5.0 + seed) + 0.1 * sin(ang * 11.0 + seed * 2.0) + 0.06 * sin(ang * 3.0 - seed);
    a = smoothstep(edge, edge - 0.12, d); if (type == 7) a *= 0.6 + 0.4 * smoothstep(0.0, 0.7, d); }
  if (a < 0.01) discard; outColor = vec4(vColor.rgb * a * vColor.a, a * vColor.a);
}`;
