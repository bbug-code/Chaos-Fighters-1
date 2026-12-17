'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

// Run the embedded Three.js geometry code without creating a WebGL context.
const html = readFileSync(path.join(__dirname, '..', 'gladiator-arena.html'), 'utf8')
const library = html.split('<script>')[1].split('</script>')[0]
const source = html.split('id="arena-code">')[1].split('function lathe(')[0]
const { make, Vector3 } = vm.runInNewContext(`${library}
  ${source}
  ;({ make: (kind, rows) => fighterSurface(profileFor(kind, rows), 2 * rows),
      Vector3: Three.Vector3 })
`)

test('round meshes share indices and keep outward winding in both draw ranges', () => {
  for (const rows of [12, 180, 184]) {
    const ball = make('ball', rows)
    const muscle = make('muscle', rows)
    assert.equal(ball.index, muscle.index)
    assert.equal(ball.index.array.BYTES_PER_ELEMENT, rows === 184 ? 4 : 2)
    const full = 12 * rows * (rows - 1)
    assert.equal(ball.drawRange.count, full)
    if (rows === 12) assert.equal(ball.index.count, full)
    else {
      assert.equal(ball.userData.shadowStart, full)
      assert.ok(ball.index.count > full && ball.index.count - full <= 48 * 24 * 6)
    }
    for (const mesh of [ball, muscle]) {
      const { position, normal, uv } = mesh.attributes
      const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3()
      const seam = 2 * rows * (rows + 1)
      for (let j = 0; j <= rows; j++) {
        assert.ok(a.fromBufferAttribute(position, j).equals(b.fromBufferAttribute(position, seam + j)))
        assert.equal(uv.getX(j), 0)
        assert.equal(uv.getX(seam + j), 1)
      }
      const indices = mesh.index.array
      for (let i = 0; i < indices.length; i += 3) {
        a.fromBufferAttribute(position, indices[i])
        b.fromBufferAttribute(position, indices[i+1]).sub(a)
        c.fromBufferAttribute(position, indices[i+2]).sub(a)
        n.fromBufferAttribute(normal, indices[i])
        assert.ok(b.cross(c).dot(n) > 0)
      }
    }
  }
})
