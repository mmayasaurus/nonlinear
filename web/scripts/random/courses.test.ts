// A short run of random courses, with seeds that stay the same. The long run is by hand:
// `node scripts/random/run.ts`, and its first lines say how.
import './clock.ts'
import { expect, test } from 'vitest'
import { run, tapeOf, usual, type How, type Tape } from './course.ts'

/** All courses share one clock. One that ran out of time goes on by itself, and would turn that
    clock under the next one and break it too. So each waits until the one before has ended, and
    begins nothing any more if its own time is up by then. */
let before: Promise<unknown> = Promise.resolve()
function alone(signal: AbortSignal, ...given: Parameters<typeof run>) {
  const course = before.then(() => (signal.aborted ? [] : run(...given)))
  before = course.catch(() => undefined)
  return course
}

/** Each kind of run, with seeds that once found something and some that never did. */
const kinds: [name: string, how: Partial<How>, steps: number, seeds: number[]][] = [
  ['as usual', {}, 150, [1, 7, 13, 37, 42, 44, 47, 76, 118, 131, 460, 635, 773, 839, 993, 1300, 1435, 2963, 7161, 8845, 700349]],
  ['as in the app, where each start has a new key', { alwaysNewKey: true }, 150, [1, 2, 37, 47, 1001]],
  ['no window closes', { closes: false }, 200, [1, 2, 3, 460, 525, 581, 635, 1304, 3156]],
  ['a draft is put away as AGENTS.md says', { plainThen: true, closes: false, backups: false, newKeys: false }, 120, [5000, 5012, 5022, 5033]],
  ['dragging a moved card', { places: true, backups: false, newKeys: false }, 150, [850106]],
  ['with cards that are dragged', { places: true }, 150, [140, 10004, 10005, 10010, 10028, 10263, 10625, 11563]],
]

test('810215: a move leaves the discarded draft out of the field', { timeout: 120_000 }, async ({ signal }) => {
  expect(await alone(signal, tapeOf(810215, 150))).toEqual([])
})

for (const [name, how, steps, seeds] of kinds) {
  test(`random courses, ${name}: nothing is lost, nothing is there twice, nothing waits for ever`, { timeout: 120_000 }, async ({ signal }) => {
    for (const seed of seeds) {
      // Out of time. The rest would only make the next test wait.
      if (signal.aborted) return
      const broken = await alone(signal, tapeOf(seed, steps), { ...usual, ...how })
      expect(broken, `seed ${String(seed)}`).toEqual([])
    }
  })
}

/** Courses that once broke a rule, by their steps and not by their seed: a seed gives another
    course whenever the program or the store changes. */
const tick = [0.95, 0, 0, 0, 0, 0, 1, 1]
const opened = [tick, tick, tick]
const deliver = [0.7]
const theirs = [0.55, 0, 0, 0.2, 0.5]
const found: [name: string, how: Partial<How>, tape: Tape][] = [
  ['leaving the title after a move with a comment begun', {}, [
    ...opened, [0.4], [0.1, 0, 0, 0, 0.99, 0.75], [0.17], deliver, tick, tick, tick, tick, tick, [0.1, 0, 0, 0, 0, 0.99],
  ]],
  ['leaving after the other window went on typing', {}, [
    ...opened, [0.9], tick, tick, tick, tick, [0.1, 0, 0, 0, 0.99, 0.75], [0.95, 0, 0, 0.7, 0.5], deliver,
    tick, tick, tick, [0.1, 0.7, 0, 0, 0.99, 0.75], [0.95, 0, 0, 0.7, 0.5], deliver, tick, tick, tick, [0.1, 0, 0, 0, 0, 0.99],
  ]],
  ['the second title changed first', {}, [...opened, [0.1], [0.6, 0, 0.3], deliver, theirs]],
  ['keep the area that someone else wrote', {}, [...opened, [0.1, 0, 0, 0.6, 0, 0.75], [0.6, 0, 0, 0.6, 0.8], deliver, theirs]],
  ['an answer from before the move comes after it', {}, [
    ...opened, [0.17, 0, 0.3, 0, 0, 0, 1, 1], [...deliver, 0, 0, 0, 0, 0, 1, 1], [0.4, 0, 0.7],
  ]],
  ['the form is gone when a comment is saved again', {}, [
    ...opened, [0.4], [0.46], [0.7, 0, 0, 0.9, 0.7], [0.55, 0, 0, 0.65], deliver,
  ]],
  ['back to the first title before the answer', {}, [...opened, [0.1, 0, 0, 0, 0, 0.85]]],
  ['another save before the first answer', {}, [...opened, [0.1, 0, 0, 0, 0, 0.9]]],
  ['the other issue has a new title', {}, [...opened, tick, tick, [0.6, 0, 0.3]]],
  // A draft of a description is in a backup. After going back to it, the owner changes that
  // description, and the window moves the draft on to stand on the new text. That is the
  // owner's own change of that field, and nothing that goes to other data by itself.
  ['the owner changes a field whose draft is older than the backup', { closes: false }, [
    [0.5782, 0.8717, 0.9926, 0.0728, 0.7178, 0.895, 0.3708, 0.3006],
    [0.93, 0.3726, 0.6635, 0.887, 0.7763, 0.4924, 0.1697, 0.3389],
    [0.5415, 0.0432, 0.8893, 0.0115, 0.5545, 0.1894, 0.9351, 0.1327],
    [0.8709, 0.4359, 0.5802, 0.5784, 0.1673, 0.6038, 0.157, 0.4867],
    [0.8762, 0.1046, 0.8314, 0.5251, 0.5653, 0.7918, 0.388, 0.952],
    [0.8491, 0.0331, 0.8888, 0.1999, 0.5787, 0.6428, 0.3176, 0.8503],
    [0.8981, 0.084, 0.1279, 0.8388, 0.4588, 0.1031, 0.58, 0.7211],
    [0.8549, 0.3173, 0.3939, 0.1474, 0.2447, 0.424, 0.0431, 0.7057],
    [0.3563, 0.119, 0.1786, 0.8831, 0.1317, 0.3631, 0.4722, 0.1333],
    [0.875, 0.4827, 0.8885, 0.2063, 0.9667, 0.4088, 0.6973, 0.8146],
    [0.8562, 0.9946, 0.5674, 0.0635, 0.5967, 0.2186, 0.2126, 0.139],
    [0.9242, 0.8887, 0.0093, 0.6738, 0.909, 0.9063, 0.1295, 0.9395],
    [0.3252, 0.9134, 1, 0.7495, 0.3419, 0.3396, 0.3155, 0.9563],
    [0.468, 0.5628, 0.2774, 0.8403, 0.6661, 0.1161, 0.4731, 0.2856],
    [0.841, 0.0996, 0.7812, 0.7453, 0.0381, 0.0383, 0.9319, 0.2298],
    [0.8776, 0.8218, 0.6954, 0.3086, 0.0075, 0.1069, 0.5239, 0.3666],
    [0.1353, 0.8103, 0.3602, 0.7716, 0.0228, 0.4811, 0.2983, 0.1578],
    [0.8878, 0.9148, 0.7372, 0.9488, 0.8429, 0.4471, 0.6498, 0.0974],
    [0.8663, 0.4102, 0.683, 0.7965, 0.1462, 0.9238, 0.2684, 0.8677],
    [0.8601, 0.2044, 0.9573, 0.4394, 0.9173, 0.2891, 0.0006, 0.3781],
    [0.9715, 0.3762, 0.2113, 0.5504, 0.7164, 0.1938, 0.7039, 0.3281],
    [0.1717, 0.2109, 0.0498, 0.6929, 0.2143, 0.0849, 0.858, 0.6332],
    [0.492, 0.178, 0.0194, 0.7009, 0.6471, 0.2974, 0.5386, 0.5525],
    [0.7125, 0.6853, 0.758, 0.7288, 0.0607, 0.9942, 0.2007, 0.8057],
    [0.6151, 0.0713, 0.4118, 0.2038, 0.8198, 0.7203, 0.5832, 0.3479],
    [0.8481, 0.1273, 0.7752, 0.4964, 0.0519, 0.8094, 0.7498, 0.5105],
    [0.8731, 0.8397, 0.1821, 0.172, 0.3311, 0.2218, 0.4744, 0.2379],
    [0.9708, 0.6628, 0.4856, 0.6077, 0.4561, 0.7893, 0.0825, 0.7727],
    [0.4886, 0.7269, 0.5673, 0.7392, 0.0138, 0.165, 0.3017, 0.1421],
    [0.2571, 0.1227, 0.4712, 0.8712, 0.8079, 0.1134, 0.3484, 0.5856],
  ]],
  ['the same from another window', { closes: false }, [
    [0.9036, 0.1881, 0.4483, 0.656, 0.685, 0.4919, 0.6424, 0.5184],
    [0.8906, 0.3963, 0.677, 0.9704, 0.1175, 0.6435, 0.3325, 0.4152],
    [0.8289, 0.1927, 0.3008, 0.215, 0.8974, 0.3019, 0.8997, 0.233],
    [0.9007, 0.0174, 0.9791, 0.1536, 0.3338, 0.3816, 0.2765, 0.0894],
    [0.8709, 0.7348, 0.8975, 0.0029, 0.9117, 0.9045, 0.7792, 0.2561],
    [0.8398, 0.9408, 0.781, 0.9627, 0.545, 0.2886, 0.515, 0.0262],
    [0.3674, 0.9785, 0.2342, 0.9408, 0.8543, 0.7616, 0.5482, 0.6494],
    [0.8752, 0.812, 0.8574, 0.7291, 0.8264, 0.787, 0.4019, 0.0897],
    [0.8603, 0.822, 0.9471, 0.8507, 0.0405, 0.9068, 0.4949, 0.3646],
    [0.8124, 0.7155, 0.1709, 0.6811, 0.5971, 0.5489, 0.2653, 0.7312],
    [0.8713, 0.2576, 0.096, 0.7576, 0.3864, 0.7928, 0.7869, 0.8155],
    [0.9909, 0.8089, 0.1734, 0.5427, 0.4029, 0.512, 0.1065, 0.5087],
    [0.9277, 0.3929, 0.9695, 0.2123, 0.6119, 0.7055, 0.9689, 0.3745],
    [0.1888, 0.7878, 0.1704, 0.28, 0.8721, 0.9983, 0.9568, 0.5962],
    [0.8535, 0.4895, 0.2373, 0.8971, 0.354, 0.9417, 0.8089, 0.6584],
    [0.8756, 0.7553, 0.8955, 0.6466, 0.6338, 0.4839, 0.2071, 0.2774],
    [0.8811, 0.2042, 0.685, 0.1401, 0.1162, 0.8459, 0.0303, 0.1054],
    [0.8566, 0.5365, 0.278, 0.0513, 0.7767, 0.4415, 0.3602, 0.3329],
    [0.877, 0.559, 0.9521, 0.294, 0.3459, 0.4399, 0.3469, 0.6043],
    [0.6521, 0.5712, 0.9861, 0.7573, 0.4997, 0.6419, 0.95, 0.804],
    [0.9497, 0.9455, 0.6418, 0.6015, 0.94, 0.0089, 0.6518, 0.3119],
    [0.5132, 0.192, 0.8642, 0.2228, 0.5197, 0.3751, 0.4575, 0.268],
    [0.8533, 0.6943, 0.8849, 0.909, 0.9656, 0.2229, 0.6205, 0.2795],
    [0.85, 0.5723, 0.2866, 0.2382, 0.3299, 0.3807, 0.0607, 0.7306],
    [0.967, 0.8903, 0.3337, 0.8567, 0.9157, 0.4307, 0.0448, 0.9172],
    [0.2894, 0.8019, 0.7609, 0.0249, 0.2388, 0.4672, 0.3055, 0.9001],
    [0.2051, 0.8022, 0.4982, 0.9435, 0.9196, 0.1591, 0.2861, 0.8678],
  ]],
]

for (const [name, how, tape] of found) {
  test(`a course that was found: ${name}`, { timeout: 120_000 }, async ({ signal }) => {
    expect(await alone(signal, tape, { ...usual, ...how })).toEqual([])
  })
}
