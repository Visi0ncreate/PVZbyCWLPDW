// v75: powietrze. Jedna funkcja koloru oddali dla mgły i nieba na horyzoncie, więc dalekie góry i miasta wtapiają się w niebo.
// v83: ponury klimat – listopadowy zmierzch. Powietrze jest zimne i ciężkie, mgła leży nisko, a jedyne ciepło to rdzawa łuna
// nisko nad horyzontem (tam, gdzie zaszło słońce) i światła ludzi: latarnie, okna, reflektory i koguty (moodLight.js).
// Mgłę i światła dostają naraz wszystkie materiały, w kawałkach shaderów three.js – import tego pliku wystarcza.
import * as THREE from 'three';
import { SUN_DIR, AIR } from './daytime.js';

export { SUN_DIR };
// d – kierunek patrzenia (świat), base – kolor mgły (liniowy). uAir – kolor i siła łuny od strony słońca (daytime.js): w deszczu i nocą gaśnie.
export const AIR_GLSL = `
uniform vec4 uAir;
vec3 airLight(vec3 d, vec3 base) {
  float s = max(dot(d, normalize(vec3(${SUN_DIR.x.toFixed(5)}, 0.0, ${SUN_DIR.z.toFixed(5)}))), 0.0);
  float low = exp(-max(d.y, 0.0) * 7.0);
  return mix(base, uAir.rgb, uAir.a * low * (0.16 * s * s + 0.52 * pow(s, 9.0)));
}`;

// ------------------------------------------------------------------ biel
// v91: poświata (postfx.js, próg BLOOM_AT) jest dla źródeł światła i odblasków. Matowa powierzchnia – pasy, ściana, dach radiowozu – nawet w pełnym
// świetle ma zostać poniżej progu, inaczej biel zalewa obraz. Od MATTE.from jasność rośnie coraz wolniej i nie przekracza MATTE.max; odcień zostaje.
export const BLOOM_AT = 0.80, MATTE = { from: 0.42, max: 0.72 };
export function matte(c) { // to samo co w shaderze, dla świateł wypieczonych w kolorach (interiorKit.js); c – [r, g, b] liniowo
  const m = Math.max(c[0], c[1], c[2]), w = MATTE.max - MATTE.from; if (m <= MATTE.from) return c;
  const k = (MATTE.max - w * Math.exp((MATTE.from - m) / w)) / m; c[0] *= k; c[1] *= k; c[2] *= k; return c;
}
const F = (v) => v.toFixed(4), MATTE_GLSL = `
  vec3 matte( vec3 c ) { float m = max( c.r, max( c.g, c.b ) ); return m <= ${F(MATTE.from)} ? c : c * ( ( ${F(MATTE.max)} - ${F(MATTE.max - MATTE.from)} * exp( ( ${F(MATTE.from)} - m ) / ${F(MATTE.max - MATTE.from)} ) ) / m ); }`;

// ------------------------------------------------------------------ światła w zmierzchu
// Zamiast setek prawdziwych lamp (każda kosztuje wszystkie materiały): jedna mapa światła wyspy z góry (RGB = kolor, A = wysokość
// lampy; moodLight.js) i kilka świateł ruchomych – reflektory (stożek) i koguty (kula). Uniformy są wspólne dla wszystkich
// materiałów, dlatego clone() zwraca ten sam obiekt.
export const BEAMS = 5;
const shared = (o) => { o.clone = () => o; return o; };
export const LAMP_Y0 = 20, LAMP_YK = 300; // wysokość lampy w kanale A: (y + Y0) / YK
const dark = shared(new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1)); dark.needsUpdate = true;
export const LIGHTS = {
  uLampMap: { value: dark }, uLampK: { value: shared(new THREE.Vector4(1450, 2900, 1, 0)) }, // połowa i bok mapy, siła, wolne
  uBeamA: { value: Array.from({ length: BEAMS }, () => shared(new THREE.Vector4())) }, // x, y, z, siła
  uBeamB: { value: Array.from({ length: BEAMS }, () => shared(new THREE.Vector4())) }, // kierunek x, z; rodzaj: 0 reflektory, 1 czerwony, 2 niebieski; połowa rozstawu reflektorów
};
export function setLampMap(tex, half) { LIGHTS.uLampMap.value = tex ? shared(tex) : dark; LIGHTS.uLampK.value.x = half; LIGHTS.uLampK.value.y = half * 2; for (const u of libs) u.uLampMap.value = LIGHTS.uLampMap.value; }
const libs = ['lambert', 'phong', 'standard', 'physical', 'toon'].map((k) => Object.assign(THREE.ShaderLib[k].uniforms, { uLampMap: { value: dark }, uLampK: LIGHTS.uLampK, uBeamA: LIGHTS.uBeamA, uBeamB: LIGHTS.uBeamB }));

// łuna jest we mgle każdego materiału, także bez oświetlenia
for (const s of Object.values(THREE.ShaderLib)) if (s.uniforms.fogColor) s.uniforms.uAir = AIR;

const LIT = '#if defined( USE_FOG ) && ( defined( LAMBERT ) || defined( STANDARD ) || defined( PHONG ) || defined( TOON ) )';
const LIGHT_PARS = `
${LIT}
  uniform sampler2D uLampMap; uniform vec4 uLampK, uBeamA[ ${BEAMS} ], uBeamB[ ${BEAMS} ];
  float moodWet = 0.0; // mokra nawierzchnia (materials.js): jak mocno odbija latarnie${MATTE_GLSL}
  vec4 lampAt( vec2 xz ) { vec4 t = texture2D( uLampMap, ( xz + uLampK.x ) / uLampK.y ); return vec4( t.rgb * t.rgb * 2.0 * uLampK.z, t.a * ${LAMP_YK.toFixed(1)} - ${LAMP_Y0.toFixed(1)} ); }
#endif`;
const LIGHT_MAIN = `
${LIT}
{
  // zwiędła, listopadowa zieleń: trawa i liście szarzeją, inne kolory zostają
  float mG = clamp( ( outgoingLight.g - max( outgoingLight.r * 0.92, outgoingLight.b ) ) / max( outgoingLight.g, 0.0001 ) * 3.2, 0.0, 1.0 );
  vec3 mD = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse; // światło rozproszone; reszta to odblaski i to, co samo świeci
  outgoingLight = mix( outgoingLight, dot( outgoingLight, vec3( 0.25, 0.65, 0.10 ) ) * vec3( 1.12, 0.96, 0.72 ), mG * 0.62 );
  mD = mix( mD, dot( mD, vec3( 0.25, 0.65, 0.10 ) ) * vec3( 1.12, 0.96, 0.72 ), mG * 0.62 );
  vec3 mP = vFogW + cameraPosition, mN = normalize( normal ), mUp = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ), mL = vec3( 0.0 );
  vec4 mT = lampAt( mP.xz );
  // pod lampą jasno, nad nią szybko ciemno (dachy), w piwnicach wcale
  float mH = mT.a - mP.y; mL += mT.rgb * smoothstep( -3.5, 0.5, mH ) * smoothstep( 13.0, 9.0, mH ) * ( 0.62 + 0.38 * dot( mN, mUp ) );
  if ( moodWet > 0.0 ) { // odbicie latarni w kałuży: promień odbity od ziemi trafia w wysokość lampy
    vec3 mR = normalize( vFogW ); float mU = max( - mR.y, 0.035 ); vec4 mQ = lampAt( mP.xz + mR.xz / mU * 6.6 );
    outgoingLight += mQ.rgb * mQ.rgb * moodWet * smoothstep( 13.0, 9.0, mQ.a - mP.y ) * step( mP.y, mQ.a ) * 0.36;
  }
  for ( int i = 0; i < ${BEAMS}; i ++ ) {
    vec4 bA = uBeamA[ i ], bB = uBeamB[ i ]; if ( bA.w <= 0.0 ) continue;
    vec3 bP = mP - bA.xyz; float bD = length( bP ); if ( bD > 55.0 ) continue;
    vec3 bV = bP / max( bD, 0.01 ); float bN = 0.30 + 0.70 * max( - dot( mN, ( viewMatrix * vec4( bV, 0.0 ) ).xyz ), 0.0 );
    if ( bB.z < 0.5 ) { // para reflektorów: dwa stożki, każdy ze swojej lampy, lekko rozchylone (motocykl: oba w jednym miejscu)
      float bC = 0.0; vec2 bS = vec2( bB.y, - bB.x );
      for ( int k = -1; k <= 1; k += 2 ) { vec3 bQ = bP - vec3( bS.x, 0.0, bS.y ) * bB.w * float( k ); bC += smoothstep( 0.925, 0.992, dot( normalize( bQ ), normalize( vec3( bB.x, -0.09, bB.y ) + vec3( bS.x, 0.0, bS.y ) * 0.05 * float( k ) * step( 0.01, bB.w ) ) ) ); }
      mL += vec3( 1.0, 0.86, 0.62 ) * bA.w * ( 0.35 + 0.65 * bN ) * bC * 1.15 * smoothstep( 55.0, 18.0, bD ) * smoothstep( 0.3, 1.6, bD ) * 7.0 / ( 3.0 + bD * 0.35 );
    }
    else mL += ( bB.z < 1.5 ? vec3( 1.0, 0.05, 0.04 ) : vec3( 0.05, 0.18, 1.0 ) ) * bA.w * bN * smoothstep( 26.0, 2.0, bD ) * 6.0 / ( 2.0 + bD );
  }
  outgoingLight = max( outgoingLight - mD, 0.0 ) + matte( mD + diffuseColor.rgb * mL );
}
#endif
`;

const C = THREE.ShaderChunk;
C.fog_pars_vertex = C.fog_pars_vertex.replace('varying float vFogDepth;', 'varying float vFogDepth; varying vec3 vFogW;');
C.fog_vertex = C.fog_vertex.replace('vFogDepth = - mvPosition.z;', 'vFogDepth = - mvPosition.z; vFogW = mvPosition.xyz * mat3( viewMatrix );');
C.fog_pars_fragment = C.fog_pars_fragment.replace('varying float vFogDepth;', `varying float vFogDepth; varying vec3 vFogW;${AIR_GLSL}`) + LIGHT_PARS;
const OPAQUE = C.opaque_fragment; C.opaque_fragment = LIGHT_MAIN + OPAQUE;
// Mgła gęstnieje już od kilkudziesięciu metrów i leży w dolinach; szczyty i dachy wieżowców wystają ponad nią.
const fog = (start, density, flat, low, height) => `
#ifdef USE_FOG
  float fogD = length( vFogW ), fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
  float fogLow = exp( - max( vFogW.y + cameraPosition.y - 6.0, 0.0 ) / ${height.toFixed(1)} );
  fogFactor = max( fogFactor, ( 1.0 - exp( - max( fogD - ${start.toFixed(1)}, 0.0 ) / fogFar * ${density.toFixed(2)} ) ) * ( ${flat.toFixed(2)} + ${low.toFixed(2)} * fogLow ) );
  #ifdef TONE_MAPPING
    // obraz idzie prosto na ekran (Niska): kolor mgły jest już w sRGB
    vec3 fogAir = sRGBTransferOETF( vec4( toneMapping( airLight( vFogW / max( fogD, 0.001 ), sRGBTransferEOTF( vec4( fogColor, 1.0 ) ).rgb ) ), 1.0 ) ).rgb;
  #else
    vec3 fogAir = airLight( vFogW / max( fogD, 0.001 ), fogColor );
  #endif
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogAir, fogFactor );
#endif
`;
C.fog_fragment = fog(12, 3.1, 0.42, 0.44, 38);
// Tło menu (dev/menu-tlo.html) ma własną noc – bierze zwykłe, przejrzyste powietrze. Wołać przed pierwszym rysowaniem.
export function clearAir() { C.fog_fragment = fog(0, 0.36, 0.30, 0.34, 55); C.opaque_fragment = OPAQUE; AIR.value.w = 0; }
