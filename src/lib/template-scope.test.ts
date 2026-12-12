import { describe, expect, test } from 'vitest';
import {
  FEATURE_TEMPLATES,
  featureTemplatePage,
  missingFeatureTemplates,
} from './feature-templates';
import { templateAvailable, templateWorkspaces } from './template-scope';
import { instantiateTemplate, templateTitle } from './templates';
import {
  FINANCE_BLUEPRINT,
  LEETCODE_BLUEPRINT,
  planBlueprint,
  validateBlueprint,
} from './workspace-blueprints';

const blog = { id: 'blog', features: [] };
const leetcode = { id: 'lc', features: ['leetcode'] };
const finance = { id: 'money', features: ['finance'] };
const page = (frontmatter: Record<string, unknown>, workspaceId = 'lc') => ({
  workspaceId,
  template: true,
  frontmatter: { template: true, ...frontmatter },
});

describe('template scope', () => {
  test('a template belongs to its own workspace unless shared', () => {
    const own = page({});
    expect(templateAvailable(own, leetcode)).toBe(true);
    expect(templateAvailable(own, blog)).toBe(false);
    expect(
      templateAvailable(page({ templateWorkspaces: ['blog'] }), blog)
    ).toBe(true);
    expect(
      templateAvailable(page({ templateWorkspaces: ['*'] }), finance)
    ).toBe(true);
    expect(
      templateAvailable({ ...own, deletedAt: '2026-01-01' }, leetcode)
    ).toBe(false);
    expect(templateAvailable({ ...own, template: false }, leetcode)).toBe(
      false
    );
    expect(
      templateWorkspaces({ templateWorkspaces: ['a', 'a', 3, ''] })
    ).toEqual(['a']);
  });

  test('a feature template stays where the feature is on, even when shared', () => {
    const solution = page({
      templateFeature: 'leetcode',
      templateWorkspaces: ['*'],
    });
    expect(templateAvailable(solution, leetcode)).toBe(true);
    expect(templateAvailable(solution, blog)).toBe(false);
    expect(templateAvailable(solution, finance)).toBe(false);
  });
});

describe('feature templates', () => {
  test('each copy is marked with its feature and added once', () => {
    const [review] = FEATURE_TEMPLATES.finance;
    const copy = featureTemplatePage(review, 'money');
    expect(copy.frontmatter).toMatchObject({
      title: '每月財務回顧',
      template: true,
      published: false,
      workspaceId: 'money',
      templateFeature: 'finance',
      templateKey: 'finance/monthly-review-tpl',
    });
    const pages = [{ workspaceId: 'money', frontmatter: copy.frontmatter }];
    expect(
      missingFeatureTemplates('finance', 'money', pages).map((t) => t.key)
    ).toEqual([
      'stock-research-tpl',
      'investment-decision-tpl',
      'annual-review-tpl',
      'portfolio-rebalance-tpl',
      'big-purchase-tpl',
    ]);
    // Another workspace's copy does not count.
    expect(missingFeatureTemplates('finance', 'other', pages)).toHaveLength(6);
  });

  test('finance templates only use finance blocks and valid placeholders', () => {
    const now = new Date(2026, 11, 12, 9, 30);
    expect(templateTitle('財務回顧 {month}', now)).toBe('財務回顧 2026-12');
    expect(templateTitle('年度財務回顧 {year}', now)).toBe('年度財務回顧 2026');
    const finance = new Set([
      'FinanceAccounts',
      'FinanceUpcoming',
      'FinanceNetWorth',
      'FinanceBudget',
      'FinanceGoals',
      'TemplateValue',
    ]);
    for (const template of FEATURE_TEMPLATES.finance) {
      const body = instantiateTemplate(template.markdown, now);
      expect(body, template.key).not.toContain('<TemplateValue');
      expect(body, template.key).not.toMatch(/\{(date|month|year)\}/);
      for (const [, name] of template.markdown.matchAll(/<([A-Z]\w*)/g))
        expect(finance.has(name), `${template.key}: <${name}>`).toBe(true);
    }
  });

  test('blueprints copy their feature templates with the same marks', () => {
    for (const blueprint of [FINANCE_BLUEPRINT, LEETCODE_BLUEPRINT]) {
      validateBlueprint(blueprint);
      const plan = planBlueprint(blueprint, { workspaceName: blueprint.name });
      const templates = plan.items.filter((item) => item.kind === 'template');
      expect(templates.length).toBeGreaterThan(0);
      for (const item of templates)
        expect(item.frontmatter).toMatchObject({
          templateFeature: blueprint.features?.[0],
          templateKey: `${blueprint.features?.[0]}/${item.key}`,
        });
    }
    expect(FINANCE_BLUEPRINT.features).toEqual(['finance']);
  });
});
