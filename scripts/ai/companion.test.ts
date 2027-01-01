import {
  mkdtemp,
  readdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from 'vitest';
import { testVrm } from '../lib/companion-vrm-fixture.mjs';
import {
  cleanLook,
  createCompanions,
  MAX_AVATAR_BYTES,
  parseReply,
} from './companion.mjs';

test('parseReply: the face, the words and what to remember, tags never spoken', () => {
  expect(parseReply('[happy] 真的嗎？太好了！[記住：喜歡吃拉麵]')).toEqual({
    emotion: 'happy',
    intensity: 1,
    text: '真的嗎？太好了！',
    remember: ['喜歡吃拉麵'],
  });
  expect(parseReply('沒有標籤')).toEqual({
    emotion: 'neutral',
    intensity: 0,
    text: '沒有標籤',
    remember: [],
  });
  expect(parseReply('[happy] 嘿嘿，好舒服。').intensity).toBe(0.7);
  expect(parseReply('[shy] 嗯').intensity).toBe(0.7);
  expect(parseReply('[dancing] 嗯 [shy]').text).toBe('嗯');
  expect(parseReply('[dancing] 嗯').emotion).toBe('neutral');
  // COMP37: a known tag wins; a missing or unknown tag is guessed locally.
  expect(parseReply('[sad] 太好了！').emotion).toBe('sad');
  expect(parseReply('太好了！').emotion).toBe('happy');
  expect(parseReply('[dancing] 我好難過').emotion).toBe('sad');
  expect(parseReply('走吧').emotion).toBe('neutral');
  expect(parseReply('我不喜歡這樣').emotion).toBe('neutral');
  expect(parseReply('我不討厭你').emotion).toBe('neutral');
  expect(parseReply('別難過').emotion).toBe('neutral');
  expect(parseReply('沒生氣').emotion).toBe('neutral');
  // A known scene is picked up and never spoken; an unknown one is dropped.
  expect(parseReply('[happy] 好漂亮！[場景：夕陽]')).toMatchObject({
    text: '好漂亮！',
    scene: '夕陽',
  });
  const unknown = parseReply('走吧 [場景：月球]');
  expect(unknown.text).toBe('走吧');
  expect(unknown.scene).toBeUndefined();
  expect(parseReply('[happy] 嗨！[動作：點頭]')).toEqual({
    text: '嗨！',
    emotion: 'happy',
    intensity: 1,
    remember: [],
    action: 'nod',
  });
  expect(parseReply('[shy] 嗯 [動作：揮手]').action).toBe('wave');
  expect(parseReply('走吧 [動作：跳舞]').action).toBeUndefined();
  expect(parseReply('走吧 [動作：跳舞]').text).toBe('走吧');
});

test('cleanLook keeps known choices and colors only', () => {
  expect(
    cleanLook({ hair: 'bob', hairColor: '#FF0000', accessory: 'crown', x: 1 })
  ).toMatchObject({ hair: 'bob', hairColor: '#ff0000', accessory: 'heart' });
  expect(cleanLook({ renderer: 'https://example.com' }).renderer).toBe('svg');
  expect(cleanLook({ renderer: '3d' }).renderer).toBe('3d');
  expect(cleanLook({ renderer: 'vrm' }).renderer).toBe('vrm');
  expect(cleanLook({ outfit: 'hoodie' }).outfit).toBe('hoodie');
  expect(cleanLook({ outfit: 'other' }).outfit).toBe('vneck');
  expect(cleanLook({ skin: 'red' }).skin).toBe('#ffe9de');
});

test('companions: files per companion, one MDX per day, memory, touch, model and failures', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'companion-'));
  const asked: Record<string, unknown>[] = [];
  let clock = new Date('2026-12-31T10:00:00Z');
  let fail = false;
  const companions = createCompanions({
    root,
    now: () => clock,
    generate: async (request) => {
      asked.push(request);
      if (fail) throw new Error('模型離線');
      return { text: '[shy] 嘿嘿，謝謝你。[記住：養了一隻貓叫麻糬]' };
    },
    diary: async () => '今天：寫程式',
  });
  const [wakaba] = await companions.list();
  expect(wakaba).toMatchObject({
    id: 'wakaba',
    name: '若葉',
    idleTalk: false,
    idleDelay: 20,
    idleLimit: 2,
  });

  const first = await companions.say({
    companionId: 'wakaba',
    text: '我家的貓叫麻糬',
  });
  expect(first.emotion).toBe('shy');
  const today = companions.today();
  const file = await readFile(
    path.join(root, 'wakaba', `${today}.mdx`),
    'utf8'
  );
  expect(file).toContain('title: 若葉 · ');
  expect(file).toContain('我家的貓叫麻糬');
  expect(await readFile(path.join(root, 'wakaba', 'memory.md'), 'utf8')).toBe(
    `- ${today} 養了一隻貓叫麻糬\n`
  );

  await companions.say({ companionId: 'wakaba', touch: 'head' });
  expect(String(asked[1].instruction)).toContain('摸了摸你的頭');
  expect(String(asked[1].context)).toContain('養了一隻貓叫麻糬');
  expect(asked[1].history).toHaveLength(2);
  expect(asked[1].model).toBeUndefined();

  // The next day is a new file, and yesterday is still in the history.
  clock = new Date('2027-01-01T10:00:00Z');
  await companions.say({ companionId: 'wakaba', text: '早安' });
  expect(await companions.days('wakaba')).toEqual([companions.today(), today]);
  expect(asked[2].history).toHaveLength(4);

  // A second companion with its own look, voice, persona and model.
  const mio = await companions.save({
    name: '澪',
    model: 'qwen3:8b',
    look: { hair: 'twintails', hairColor: '#e46a8c' },
    voice: {
      pitch: 1.4,
      rate: 2.5,
      name: ' com.apple.voice.premium.zh-TW.Meijia ',
    },
    persona: '你是澪，個性活潑。',
  });
  expect(mio.voice).toEqual({
    pitch: 1.4,
    rate: 1.05,
    name: 'com.apple.voice.premium.zh-TW.Meijia',
  });
  await companions.say({ companionId: mio.id, text: '嗨' });
  expect(asked[3]).toMatchObject({ model: 'qwen3:8b' });
  expect(String(asked[3].instruction)).toContain('你是澪');
  expect(asked[3].history).toEqual([]);
  const quiet = await companions.save({
    ...wakaba,
    idleTalk: true,
    idleDelay: 8,
    idleLimit: 3,
  });
  expect(quiet).toMatchObject({ idleTalk: true, idleDelay: 8, idleLimit: 3 });
  await companions.say({
    companionId: 'wakaba',
    touch: 'quiet',
    via: 'call',
  });
  expect(String(asked.at(-1)?.instruction)).toContain('一陣子沒說話');
  expect((await companions.list()).map((c) => c.name).sort()).toEqual(
    ['澪', '若葉'].sort()
  );
  // Editing keeps the days and memory.
  await companions.save({ ...mio, name: '澪醬' });
  expect((await companions.profile(mio.id)).name).toBe('澪醬');
  expect(await companions.days(mio.id)).toHaveLength(1);

  // Memory edited by the user; a deleted companion goes to .trash.
  expect(
    await companions.setMemory('wakaba', [
      ' 喜歡  拉麵 ',
      '',
      '2026-12-30 養貓',
    ])
  ).toEqual(['2027-01-01 喜歡 拉麵', '2026-12-30 養貓']);
  expect(await readFile(path.join(root, 'wakaba', 'memory.md'), 'utf8')).toBe(
    '- 2027-01-01 喜歡 拉麵\n- 2026-12-30 養貓\n'
  );
  const extra = await companions.save({ name: '暫時' });
  await companions.remove(extra.id);
  expect((await companions.list()).map((c) => c.id)).not.toContain(extra.id);
  const trash = await readdir(path.join(root, '.trash'));
  expect(trash).toHaveLength(1);
  expect(trash[0].startsWith(extra.id)).toBe(true);
  await expect(companions.remove('.trash')).rejects.toThrow('找不到');

  // A call: both turns marked via="call", the reply told it is spoken.
  await companions.say({ companionId: 'wakaba', text: '打給你', via: 'call' });
  expect(String(asked.at(-1)?.instruction)).toContain('現在是通話');
  expect(String(asked[0].instruction)).toContain('現在是傳訊息');
  const called = await companions.latest('wakaba');
  expect(called?.via).toBe('call');
  expect(
    await readFile(path.join(root, 'wakaba', '2027-01-01.mdx'), 'utf8')
  ).toMatch(/<Message role="user" at="[^"]+" via="call">\s+打給你/);

  // 關於我 reaches every companion; the preview shows what she is told.
  await companions.setAboutMe('  我叫阿新，住台北。  ');
  expect(await readFile(path.join(root, 'me.md'), 'utf8')).toBe(
    '我叫阿新，住台北。\n'
  );
  await companions.say({ companionId: 'wakaba', text: '你好' });
  expect(String(asked.at(-1)?.context)).toContain(
    '<about_user>\n我叫阿新，住台北。\n</about_user>'
  );
  const told = await companions.preview('wakaba', 'call');
  expect(told.instruction).toContain('現在是通話');
  expect(told.context).toContain('養了一隻貓叫麻糬');
  expect((await companions.list()).map((c) => c.id)).not.toContain('me.md');
  await expect(companions.setAboutMe('字'.repeat(2001))).rejects.toThrow(
    '太長了'
  );

  // The diary is read only after the user allows it.
  expect(await companions.readsDiary()).toBe(false);
  expect(told.context).not.toContain('<user_diary>');
  await companions.setReadsDiary(true);
  expect((await companions.preview('wakaba', 'text')).context).toContain(
    '<user_diary>\n他同意讓你看的日記整理（只在自然的時候提起，不要逐條念出來）：\n今天：寫程式\n</user_diary>'
  );
  await companions.setReadsDiary(false);

  fail = true;
  const failed = await companions.say({ companionId: 'wakaba', text: '在嗎' });
  expect(failed.chat.messages.at(-2)?.content).toBe('在嗎');
  expect(failed.chat.messages.at(-1)?.error).toBe('模型離線');
  await expect(
    companions.say({ companionId: 'wakaba', text: ' ' })
  ).rejects.toThrow('請輸入');
  await expect(
    companions.say({ companionId: '../pages', text: 'x' })
  ).rejects.toThrow('找不到');
});

test('conversation summary keeps hand edits and a failed fold still replies', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'companion-summary-'));
  const asked: Record<string, unknown>[] = [];
  let failSummary = false;
  const companions = createCompanions({
    root,
    generate: async (request) => {
      asked.push(request);
      if (String(request.instruction).includes('對話摘要')) {
        if (failSummary) throw new Error('摘要失敗');
        return { text: `（還沒有）摘要 ${asked.length}` };
      }
      return { text: '[happy] 好。' };
    },
  });
  await companions.list();
  for (let i = 0; i < 11; i += 1)
    await companions.say({ companionId: 'wakaba', text: `第 ${i} 句` });
  const summaryFile = path.join(root, 'wakaba', 'summary.md');
  expect(await readFile(summaryFile, 'utf8')).toMatch(/^摘要 /);
  expect(String(asked.at(-1)?.context)).toContain('第 0 句');
  expect(String(asked.at(-1)?.context)).toContain('既有摘要：\n無');
  expect((await companions.preview('wakaba', 'text')).context).toContain(
    '<summary>'
  );

  await companions.setSummary('wakaba', '手改：他養了貓');
  expect(await companions.summary('wakaba')).toBe('手改：他養了貓');
  await companions.say({ companionId: 'wakaba', text: '第 11 句' });
  const fold = asked.findLast((request) =>
    String(request.instruction).includes('對話摘要')
  );
  expect(String(fold?.context)).toContain('手改：他養了貓');
  expect(await readFile(summaryFile, 'utf8')).toMatch(/^摘要 /);

  failSummary = true;
  const before = await readFile(summaryFile, 'utf8');
  const replied = await companions.say({
    companionId: 'wakaba',
    text: '還在嗎',
  });
  expect(replied.chat.messages.at(-1)?.content).toBe('好。');
  expect(await readFile(summaryFile, 'utf8')).toBe(before);
});

test('avatars stay in their companion folder and must be binary glTF', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'companion-avatar-'));
  const companions = createCompanions({
    root,
    generate: async () => ({ text: '' }),
  });
  await companions.list();
  await expect(companions.avatar('../outside')).rejects.toMatchObject({
    status: 404,
  });
  await expect(companions.avatar('wakaba')).rejects.toMatchObject({
    status: 404,
  });
  const profile = path.join(root, 'wakaba', 'profile.md');
  await writeFile(
    profile,
    '---\nname: 若葉\ncustom: keep\nlook:\n  detail: keep\nvoice:\n  name: old\n---\n'
  );
  await companions.save({
    id: 'wakaba',
    name: '若葉',
    look: { renderer: 'vrm' },
  });
  const saved = await readFile(profile, 'utf8');
  expect(saved).toContain('custom: keep');
  expect(saved).toContain('detail: keep');
  expect(saved).not.toContain('name: old');
  const file = path.join(root, 'wakaba', 'avatar.vrm');
  await writeFile(file, '<html>');
  await expect(companions.avatar('wakaba')).rejects.toMatchObject({
    status: 400,
  });
  const other = await companions.save({ name: '澪' });
  await symlink(file, path.join(root, other.id, 'avatar.vrm'));
  await expect(companions.avatar(other.id)).rejects.toMatchObject({
    status: 404,
  });
});

test('VRM uploads reject invalid and incomplete replacements without changing the current model', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'companion-avatar-'));
  try {
    const companions = createCompanions({
      root,
      generate: async () => ({ text: '' }),
    });
    const { id } = await companions.save({ name: 'VRM' });
    const model = testVrm();
    async function* body(bytes: Buffer) {
      yield bytes;
    }
    expect(await companions.saveAvatar(id, body(model))).toEqual({
      present: true,
    });
    await expect(
      companions.saveAvatar(
        id,
        body(testVrm('https://example.invalid/model.bin'))
      )
    ).rejects.toThrow('貼圖與資源必須內嵌');
    await expect(
      companions.saveAvatar(id, body(Buffer.alloc(MAX_AVATAR_BYTES + 1)))
    ).rejects.toMatchObject({ status: 413 });
    async function* interrupted() {
      yield model.subarray(0, 80);
      throw new Error('upload interrupted');
    }
    await expect(companions.saveAvatar(id, interrupted())).rejects.toThrow(
      'upload interrupted'
    );
    const dir = path.join(root, id);
    expect(await readFile(path.join(dir, 'avatar.vrm'))).toEqual(model);
    expect((await readdir(dir)).sort()).toEqual(['avatar.vrm', 'profile.md']);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
