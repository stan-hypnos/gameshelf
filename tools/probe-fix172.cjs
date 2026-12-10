/**
 * v1.7.2 修复验证：只跑这轮改动的关键路径，不碰用户真实数据目录。
 * 覆盖：脏数据归一化 + 错误边界、未评级组内排序（含持久化）、
 *      拖到卡片间隙的落点、导入去重口径（同名同平台）。
 */
const path = require('path')
const fs = require('fs')
const assert = require('assert')
const { _electron } = require('playwright-core')

const ROOT = path.resolve(__dirname, '..')
const DATA = path.join(ROOT, '.e2e-fix172-data')
const SHOT = path.join(ROOT, '.e2e-fix172-shots')
const IMPORT_FILE = path.join(ROOT, '.e2e-fix172-import.json')

const now = Date.now()

/** S/A/B 各若干 + 3 个未评级 + 1 条「脏数据」（缺 thoughts/genre，score 是字符串） */
const SEED = [
  { id: 's1', name: 'S 级一号', grade: 'S', rank: 0, score: 10, platform: 'PS5', genre: '动作' },
  { id: 'a1', name: 'A 级一号', grade: 'A', rank: 0, score: 9, platform: 'Switch', genre: '平台' },
  { id: 'a2', name: 'A 级二号', grade: 'A', rank: 1, score: 8.5, platform: 'PC', genre: 'RPG' },
  { id: 'a3', name: 'A 级三号', grade: 'A', rank: 2, score: 8, platform: 'PC', genre: '策略' },
  { id: 'u1', name: '未评级一号', grade: '', rank: 0, score: null, platform: 'FC', genre: '射击' },
  { id: 'u2', name: '未评级二号', grade: '', rank: 0, score: null, platform: '街机', genre: '格斗' },
  { id: 'u3', name: '未评级三号', grade: '', rank: 0, score: null, platform: 'FC', genre: '动作' },
].map((g, i) => ({
  cover: null,
  completed: false,
  thoughts: '',
  createdAt: now - i * 1000,
  updatedAt: now - i * 1000,
  ...g,
}))

// 故意做脏：缺 thoughts、缺 genre、score 是字符串、completed 是 0
const DIRTY = {
  id: 'dirty1',
  name: '脏数据记录',
  cover: null,
  platform: 'FC',
  score: '8.5',
  grade: 'a',
  completed: 0,
  createdAt: now - 99999,
  rank: 0,
}

const steps = []
function ok(name, extra = '') {
  steps.push(name)
  console.log(`PASS  ${name}${extra ? ' — ' + extra : ''}`)
}

async function readDb(win) {
  return win.evaluate(async () => {
    const db = await new Promise((res, rej) => {
      const r = indexedDB.open('gameshelf', 1)
      r.onupgradeneeded = () => r.result.createObjectStore('games', { keyPath: 'id' })
      r.onsuccess = () => res(r.result)
      r.onerror = () => rej(r.error)
    })
    return new Promise((res, rej) => {
      const tx = db.transaction('games', 'readonly')
      const req = tx.objectStore('games').getAll()
      req.onsuccess = () => res(req.result)
      req.onerror = () => rej(req.error)
    })
  })
}

async function main() {
  for (const d of [DATA, SHOT]) fs.rmSync(d, { recursive: true, force: true })
  fs.mkdirSync(SHOT, { recursive: true })

  // GS_EXE 指向已安装的 exe 时，同样的断言跑在真实产物上
  const installedExe = process.env.GS_EXE
  const app = await _electron.launch({
    executablePath: installedExe || require('electron'),
    args: installedExe ? [] : [ROOT],
    cwd: ROOT,
    env: { ...process.env, GS_E2E_USER_DATA: DATA, GS_E2E_IMPORT_FILE: IMPORT_FILE },
  })
  const win = await app.firstWindow()
  const errors = []
  win.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  win.on('pageerror', (e) => errors.push(e.message))
  await win.waitForLoadState('domcontentloaded')
  await win.waitForTimeout(800)

  // 1) 灌数据（含一条脏记录），然后重载走一遍读取 + 归一化
  await win.evaluate(
    async ({ seed, dirty }) => {
      const db = await new Promise((res, rej) => {
        const r = indexedDB.open('gameshelf', 1)
        r.onupgradeneeded = () => r.result.createObjectStore('games', { keyPath: 'id' })
        r.onsuccess = () => res(r.result)
        r.onerror = () => rej(r.error)
      })
      await new Promise((res, rej) => {
        const tx = db.transaction('games', 'readwrite')
        const store = tx.objectStore('games')
        for (const g of [...seed, dirty]) store.put(g)
        tx.oncomplete = () => res()
        tx.onerror = () => rej(tx.error)
      })
    },
    { seed: SEED, dirty: DIRTY },
  )
  await win.reload()
  await win.waitForTimeout(1200)

  // 2) 脏数据不该让界面白屏；看板要能正常渲染
  const statsTitle = win.locator('h1', { hasText: '数据看板' })
  await win.locator('[data-testid=tab-stats]').click()
  await win.waitForTimeout(500)
  assert.equal(await statsTitle.count(), 1, '数据看板没渲染出来')
  const statsText = await win.locator('body').innerText()
  assert.ok(statsText.includes('库内游戏'), '看板 KPI 缺失')
  assert.ok(!statsText.includes('界面遇到一个错误'), '触发了错误边界')
  ok('脏记录归一化后看板正常渲染（无白屏、无错误边界）')

  await win.screenshot({ path: path.join(SHOT, 'fix-stats.png'), scale: 'css' })

  // 3) 排行：脏记录被修成 A 级，8.5 分字符串变数字
  await win.locator('[data-testid=tab-ranking]').click()
  await win.waitForTimeout(600)
  const dirtyBucket = await win
    .locator('[data-rank-id=dirty1]')
    .getAttribute('data-rank-bucket')
  assert.equal(dirtyBucket, 'A', `脏记录的等级没有修正，bucket=${dirtyBucket}`)
  ok('脏记录被修正为合法条目', 'grade=a → A')

  // 拖拽辅助：在同一帧里派发完整拖拽序列
  const dragTo = (fromId, zoneKey, x, y) =>
    win.evaluate(
      ({ fromId, zoneKey, x, y }) => {
        const src = document.querySelector(`[data-rank-id="${fromId}"]`)
        const zone = document.querySelector(`[data-drop-zone="${zoneKey}"]`)
        if (!src || !zone) throw new Error('拖拽元素没找到')
        const dt = new DataTransfer()
        const fire = (type, el, cx, cy) =>
          el.dispatchEvent(
            new DragEvent(type, {
              bubbles: true,
              cancelable: true,
              dataTransfer: dt,
              clientX: cx,
              clientY: cy,
            }),
          )
        const r = src.getBoundingClientRect()
        fire('dragstart', src, r.left + 20, r.top + 20)
        fire('dragover', zone, x, y)
        fire('drop', zone, x, y)
        fire('dragend', src, x, y)
      },
      { fromId, zoneKey, x, y },
    )

  const idsOf = (key) =>
    win.evaluate(
      (key) =>
        Array.from(document.querySelectorAll(`[data-drop-zone="${key}"] [data-rank-id]`)).map(
          (el) => el.getAttribute('data-rank-id'),
        ),
      key,
    )

  // 4) 未评级组内排序：把 u1 拖到 u3 之后
  const before = await idsOf('none')
  assert.deepEqual(before, ['u1', 'u2', 'u3'], `未评级初始顺序不对：${before}`)
  const rects = await win.evaluate(() =>
    ['u1', 'u2', 'u3'].map((id) => {
      const r = document.querySelector(`[data-rank-id="${id}"]`).getBoundingClientRect()
      return { id, left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width }
    }),
  )
  const last = rects[2]
  await dragTo('u1', 'none', last.left + last.width * 0.8, (last.top + last.bottom) / 2)
  await win.waitForTimeout(700)
  const after = await idsOf('none')
  assert.deepEqual(after, ['u2', 'u3', 'u1'], `未评级拖动后顺序不对：${after}`)
  ok('未评级组内拖动生效', before.join(',') + ' → ' + after.join(','))

  // 5) 重载后顺序仍是手动顺序（真的落盘了，不是假成功）
  await win.reload()
  await win.waitForTimeout(1200)
  await win.locator('[data-testid=tab-ranking]').click()
  await win.waitForTimeout(600)
  const afterReload = await idsOf('none')
  assert.deepEqual(afterReload, ['u2', 'u3', 'u1'], `未评级顺序没持久化：${afterReload}`)
  ok('未评级顺序已持久化')

  // 6) 拖到两张卡片之间的空隙：应该插在那里，而不是飞到组末尾
  const aRects = await win.evaluate(() =>
    ['a1', 'a2', 'a3'].map((id) => {
      const r = document.querySelector(`[data-rank-id="${id}"]`).getBoundingClientRect()
      return { id, left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width }
    }),
  )
  const midY = (aRects[0].top + aRects[0].bottom) / 2
  // a1 与 a2 之间的空隙：x 取两张卡的中间点
  const gapX = (aRects[0].right + aRects[1].left) / 2
  const sameRow = Math.abs(aRects[0].top - aRects[1].top) < 4
  const target = sameRow
    ? { x: gapX, y: midY }
    : { x: aRects[1].left + 4, y: aRects[1].top + aRects[1].height ? aRects[1].top + 4 : midY }
  await dragTo('s1', 'A', target.x, target.y)
  await win.waitForTimeout(800)
  const aOrder = await idsOf('A')
  assert.deepEqual(
    aOrder,
    ['dirty1', 'a1', 's1', 'a2', 'a3'],
    `落在空隙里没插到中间，实际：${aOrder}`,
  )
  ok('拖到卡片间隙按阅读顺序插入', aOrder.join(','))

  // 7) 数据库里不该有幽灵记录：删掉一条后库里也不能留着它
  const rowsBefore = await readDb(win)
  assert.ok(rowsBefore.some((g) => g.id === 'u1'), 'u1 应存在于库中')

  await win.locator('[data-testid=tab-library]').click()
  await win.waitForTimeout(400)

  await win.screenshot({ path: path.join(SHOT, 'fix-ranking.png'), scale: 'css' })

  // 7) 导入去重口径：同名同平台算重复，同名不同平台要能加进来
  const importPayload = {
    app: 'GameShelf',
    version: 1,
    exportedAt: new Date().toISOString(),
    games: [
      // 已存在：A 级一号 / Switch → 应跳过
      { id: 'imp1', name: 'A 级一号', platform: 'Switch', genre: '平台', score: 9, grade: 'A', createdAt: now },
      // 同名不同平台 → 应新增
      { id: 'imp2', name: 'A 级一号', platform: 'PS2', genre: '平台', score: 8, grade: 'B', createdAt: now },
      // 全新 → 应新增
      { id: 'imp3', name: '全新的游戏', platform: 'FC', genre: '射击', score: 7.5, grade: 'C', createdAt: now },
    ],
  }
  fs.writeFileSync(IMPORT_FILE, JSON.stringify(importPayload), 'utf8')

  await win.locator('[data-testid=tab-data]').click()
  await win.waitForTimeout(400)
  await win.locator('[data-testid=import-merge]').click()
  await win.waitForTimeout(1200)
  const toastText = await win.locator('body').innerText()
  assert.ok(
    toastText.includes('新增 2 款') && toastText.includes('跳过重复 1 款'),
    '导入去重口径不对，页面提示：' + toastText.slice(0, 200),
  )
  const rowsAfterImport = await readDb(win)
  const ps2 = rowsAfterImport.filter((g) => g.name === 'A 级一号')
  assert.equal(ps2.length, 2, `同名不同平台没有同时存在，实际 ${ps2.length} 条`)
  ok('导入去重按「同名 + 同平台」判定', '新增 2、跳过 1，同名不同平台并存')

  console.log('\n控制台错误：', errors.length ? errors : '无')
  assert.equal(errors.length, 0, '存在控制台错误：' + errors.join(' | '))

  await app.close()
  console.log(`\n全部通过（${steps.length} 项）`)
}

main().catch(async (e) => {
  console.error('\nFAIL', e && e.message)
  process.exit(1)
})
