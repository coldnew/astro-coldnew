import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  formatList,
  main,
  parseArgs,
  runSteps,
  selectSteps,
  stepCommand,
  stepLabel,
} from '../verify/verify-all.mjs';
import { verifyGroups, verifyNotesSteps } from './verify-manifest.mjs';

type Command = { command: string; args: string[]; env: Record<string, string> };

const root = resolve(import.meta.dirname, '../..');
const npmScripts: Record<string, string> = JSON.parse(
  readFileSync(resolve(root, 'package.json'), 'utf8')
).scripts;

/** Splits an `&&` chain, expanding `npm run x` when x is itself a chain. */
function chainSegments(name: string): string[] {
  return npmScripts[name].split('&&').flatMap((segment) => {
    const nested = /^npm run (\S+)$/.exec(segment.trim())?.[1];
    return nested && npmScripts[nested]?.includes('&&')
      ? chainSegments(nested)
      : [segment.trim()];
  });
}

function parseSegment(segment: string): Command {
  const words = segment.split(/\s+/);
  const env: Record<string, string> = {};
  while (/^[A-Z_][A-Z0-9_]*=/.test(words[0] ?? '')) {
    const [key, value] = (words.shift() as string).split('=');
    env[key] = value;
  }
  const [command, ...args] = words;
  return { command, args, env };
}

const fixture = [
  { npmScript: 'notes:build', group: 'build', prerequisite: true },
  { script: 'scripts/a.mjs', group: 'writing' },
  { script: 'scripts/a.mjs', group: 'writing', env: { B: 'firefox' } },
  { script: 'scripts/c.mjs', group: 'git' },
];

function recorder(codes: number[] = []) {
  const calls: Command[] = [];
  const output: string[] = [];
  return {
    calls,
    output,
    log: (line: string) => output.push(line),
    error: (line: string) => output.push(line),
    now: () => 0,
    run: async (
      command: string,
      args: string[],
      env: Record<string, string>
    ) => {
      calls.push({ command, args, env });
      return codes[calls.length - 1] ?? 0;
    },
  };
}

describe('verify:notes manifest', () => {
  it('is what npm run verify:notes runs', () => {
    expect(npmScripts['verify:notes']).toMatch(
      /^node scripts\/verify\/verify-all\.mjs( |$)/
    );
  });

  it('opens with the two commands behind npm run verify:cms', () => {
    expect(chainSegments('verify:cms').map(parseSegment)).toEqual(
      verifyNotesSteps.slice(0, 2).map(stepCommand)
    );
    expect(verifyNotesSteps.slice(0, 2).map(stepLabel)).toEqual(
      chainSegments('verify:cms')
    );
  });

  it('points only at scripts and npm scripts that exist', () => {
    for (const step of verifyNotesSteps) {
      if ('script' in step)
        expect(existsSync(resolve(root, step.script)), step.script).toBe(true);
      else expect(npmScripts[step.npmScript], step.npmScript).toBeTruthy();
    }
  });

  it('gives every step a group and never repeats an identical command', () => {
    expect(verifyNotesSteps.every((step) => step.group.length > 0)).toBe(true);
    const labels = verifyNotesSteps.map(stepLabel);
    expect(new Set(labels).size).toBe(labels.length);
  });
});

describe('parseArgs', () => {
  it('defaults to the whole manifest', () => {
    expect(parseArgs([])).toEqual({
      groups: [],
      only: [],
      list: false,
      skipBuild: false,
      keepGoing: false,
      jobs: 1,
      retries: 0,
      help: false,
    });
  });

  it('reads repeatable filters in both spellings', () => {
    const options = parseArgs([
      '--group',
      'git',
      '--group=ai',
      '--only',
      'firefox',
      '--list',
      '--skip-build',
    ]);
    expect(options).toMatchObject({
      groups: ['git', 'ai'],
      only: ['firefox'],
      list: true,
      skipBuild: true,
    });
  });

  it('rejects unknown flags and missing values', () => {
    expect(() => parseArgs(['--nope'])).toThrow(/Unknown argument/);
    expect(() => parseArgs(['--group'])).toThrow(/needs a value/);
    expect(() => parseArgs(['--only', '--list'])).toThrow(/needs a value/);
    expect(() => parseArgs(['--list=yes'])).toThrow(/does not take a value/);
  });
});

describe('selectSteps', () => {
  it('returns everything in order without filters', () => {
    expect(selectSteps(fixture)).toEqual(fixture);
  });

  it('filters by group and keeps the prerequisite build first', () => {
    expect(selectSteps(fixture, { groups: ['git'] }).map(stepLabel)).toEqual([
      'npm run notes:build',
      'node scripts/c.mjs',
    ]);
    expect(
      selectSteps(fixture, { groups: ['git'], skipBuild: true }).map(stepLabel)
    ).toEqual(['node scripts/c.mjs']);
  });

  it('matches --only against the command line including env', () => {
    expect(
      selectSteps(fixture, { only: ['firefox'], skipBuild: true })
    ).toEqual([fixture[2]]);
    expect(
      selectSteps(fixture, { only: ['a.mjs'], groups: ['git', 'writing'] })
    ).toEqual(fixture.slice(0, 3));
  });

  it('refuses unknown groups and empty selections', () => {
    expect(() => selectSteps(fixture, { groups: ['nope'] })).toThrow(
      /Unknown group: nope\. Available: build, writing, git\./
    );
    expect(() => selectSteps(fixture, { only: ['zzz'] })).toThrow(/No verif/);
  });

  it('selects each real group', () => {
    for (const group of verifyGroups()) {
      const selected = selectSteps(verifyNotesSteps, {
        groups: [group],
        skipBuild: true,
      });
      expect(selected.length).toBeGreaterThan(0);
      expect(selected.every((step) => step.group === group)).toBe(true);
    }
  });
});

describe('runSteps', () => {
  it('runs every step in order with its env overrides', async () => {
    const fake = recorder();
    const { results, exitCode } = await runSteps(fixture, fake);
    expect(exitCode).toBe(0);
    expect(results.map((result) => result.ok)).toEqual([
      true,
      true,
      true,
      true,
    ]);
    expect(fake.calls).toEqual([
      { command: 'npm', args: ['run', 'notes:build'], env: {} },
      { command: 'node', args: ['scripts/a.mjs'], env: {} },
      { command: 'node', args: ['scripts/a.mjs'], env: { B: 'firefox' } },
      { command: 'node', args: ['scripts/c.mjs'], env: {} },
    ]);
  });

  it('reruns a failed check and flags a pass on retry as flaky', async () => {
    const fake = recorder([0, 1, 0, 2, 2, 0]);
    const { results, exitCode } = await runSteps(fixture, {
      ...fake,
      keepGoing: true,
      retries: 1,
    });
    expect(results.map((result) => [result.ok, result.flaky])).toEqual([
      [true, false],
      [true, true],
      [false, false],
      [true, false],
    ]);
    expect(exitCode).toBe(2);
    expect(fake.calls).toHaveLength(6);
  });

  it('never retries a failed build step', async () => {
    const fake = recorder([1]);
    const { exitCode } = await runSteps(fixture, { ...fake, retries: 2 });
    expect(exitCode).toBe(1);
    expect(fake.calls).toHaveLength(1);
  });

  it('stops at the first failure and reports its exit code', async () => {
    const fake = recorder([0, 3]);
    const { results, exitCode } = await runSteps(fixture, fake);
    expect(exitCode).toBe(3);
    expect(fake.calls).toHaveLength(2);
    expect(results.map((result) => result.ok)).toEqual([true, false]);
  });
});

describe('main', () => {
  it('lists the selection without running anything', async () => {
    const fake = recorder();
    const code = await main(['--list', '--group', 'writing'], {
      ...fake,
      steps: fixture,
    });
    expect(code).toBe(0);
    expect(fake.calls).toEqual([]);
    expect(fake.output).toEqual([formatList(fixture.slice(0, 3))]);
    expect(fake.output[0]).toContain('writing  B=firefox node scripts/a.mjs');
  });

  it('prints a per-step summary and a non-zero exit on failure', async () => {
    const fake = recorder([0, 0, 1]);
    const code = await main([], { ...fake, steps: fixture });
    expect(code).toBe(1);
    expect(fake.calls).toHaveLength(3);
    const summary = fake.output.at(-1) ?? '';
    expect(summary).toContain('PASS     0.0s  node scripts/a.mjs');
    expect(summary).toContain('FAIL     0.0s  B=firefox node scripts/a.mjs');
    expect(summary).toContain('1 of 4 steps failed (first exit 1); 1 not run.');
  });

  it('reports success for a clean run', async () => {
    const fake = recorder();
    expect(await main(['--only', 'c.mjs'], { ...fake, steps: fixture })).toBe(
      0
    );
    expect(fake.output.at(-1)).toContain('All 2 steps passed.');
  });

  it('exits 2 with usage on bad arguments, running nothing', async () => {
    const fake = recorder();
    expect(await main(['--group', 'nope'], { ...fake, steps: fixture })).toBe(
      2
    );
    expect(fake.calls).toEqual([]);
    expect(fake.output[0]).toContain('Unknown group: nope');
  });
});

describe('parallel and keep-going runs', () => {
  it('reads --jobs and --keep-going, rejecting bad job counts', () => {
    expect(parseArgs(['--jobs', '4', '--keep-going'])).toMatchObject({
      jobs: 4,
      keepGoing: true,
    });
    expect(parseArgs(['--jobs=2']).jobs).toBe(2);
    expect(() => parseArgs(['--jobs', '0'])).toThrow(/positive whole/);
    expect(() => parseArgs(['--jobs'])).toThrow(/positive whole/);
  });

  it('keeps going past failures and reports every result in manifest order', async () => {
    const fake = recorder([0, 1, 0, 0]);
    const { results, exitCode } = await runSteps(fixture, {
      ...fake,
      keepGoing: true,
    });
    expect(exitCode).toBe(1);
    expect(results.map((result) => result.ok)).toEqual([
      true,
      false,
      true,
      true,
    ]);
  });

  it('builds first, then overlaps checks up to the job limit', async () => {
    let running = 0;
    let peak = 0;
    const order: string[] = [];
    const run = async (_command: string, args: string[]) => {
      order.push(args.join(' '));
      running += 1;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running -= 1;
      return 0;
    };
    const { results } = await runSteps(fixture, { run, jobs: 2 });
    expect(order[0]).toBe('run notes:build');
    expect(peak).toBe(2);
    expect(results).toHaveLength(4);
  });

  it('stops everything when the build fails, even with --keep-going', async () => {
    const fake = recorder([2]);
    const { results, exitCode } = await runSteps(fixture, {
      ...fake,
      jobs: 3,
      keepGoing: true,
    });
    expect(exitCode).toBe(2);
    expect(fake.calls).toHaveLength(1);
    expect(results).toHaveLength(1);
  });

  it("prints only a failed step's captured output", async () => {
    const output: string[] = [];
    await runSteps(fixture.slice(1, 3), {
      run: async (_c: string, _a: string[], env: Record<string, string>) =>
        env.B
          ? { code: 1, output: 'boom detail' }
          : { code: 0, output: 'quiet' },
      log: (line: string) => output.push(line),
      keepGoing: true,
    });
    expect(output.join('\n')).toContain('boom detail');
    expect(output.join('\n')).not.toContain('quiet');
  });

  it('runs serial steps alone, after the parallel ones', async () => {
    const steps = [
      fixture[0],
      { script: 'scripts/slow.mjs', group: 'writing', serial: true },
      fixture[1],
      fixture[3],
    ];
    let running = 0;
    const seen: [string, number][] = [];
    const run = async (_command: string, args: string[]) => {
      running += 1;
      seen.push([args.join(' '), running]);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running -= 1;
      return 0;
    };
    const { results } = await runSteps(steps, { run, jobs: 3 });
    expect(seen.at(-1)).toEqual(['scripts/slow.mjs', 1]);
    expect(results.map((result) => result.step)).toEqual(steps);
  });
});
