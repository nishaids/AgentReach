import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'

const pkg = await import('../target/wasm-web/agentreach_numerics.js')
const binary = await readFile(new URL('../target/wasm-web/agentreach_numerics_bg.wasm', import.meta.url))
await pkg.default({ module_or_path: binary })
const load = async name => JSON.parse(await readFile(new URL('../../../packages/fixtures/'+name+'.json', import.meta.url)))
const fixtures = await load('golden')
const profile = await load('android')
const evaluate = query => JSON.parse(pkg.evaluate(JSON.stringify(query)))
const metres = length => evaluate({op:'metres', length}).value
assert.deepEqual(evaluate({op:'profile',record:profile}),{value:profile})
assert.equal(evaluate({op:'profile',record:{...profile,isDemo:true}}).error,'INVALID_REQUEST')
for (const {letter_height, viewing_distance, expected_arcmin} of fixtures.frontal_angular_height) {
  const angle = evaluate({op:'angular',height_m:metres(letter_height),distance_m:metres(viewing_distance)})
  assert.ok(Math.abs(angle.value-expected_arcmin)<1e-6)
}
for(const {eye_m,p1_m,p2_m,expected_arcmin} of fixtures.off_axis_vector_angle){
  const angle = evaluate({op:'span',eye_m,p1_m,p2_m})
  assert.ok(Math.abs(angle.value-expected_arcmin)<1e-6)
}
for(const {i_max,i_min,expected} of fixtures.michelson_contrast){
  assert.ok(Math.abs(evaluate({op:'michelson',high:i_max,low:i_min}).value-expected)<1e-6)
}
for(const {interval_arcmin,min_threshold_arcmin,expected} of fixtures.interval_feasibility){
  assert.equal(evaluate({op:'feasibility',interval_arcmin,target_arcmin:min_threshold_arcmin}).value,expected)
}
for(const {letter_height_m,viewing_distance_m,i_max,i_min,expected_error} of fixtures.invalid_inputs){
  const req=letter_height_m==null?{op:'michelson',high:i_max,low:i_min}:{op:'angular',height_m:letter_height_m,distance_m:viewing_distance_m}
  assert.equal(evaluate(req).error,expected_error)
}
console.log('WebAssembly parity passed on golden fixtures and Android JSON. Bytes:',binary.length)

