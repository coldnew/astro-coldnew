import { CURRENCIES } from '../../../scripts/finance/finance-currencies.mjs';
import { parseKnowledge } from '../../lib/knowledge-syntax';
export function readFinanceView(node: any) {
  if (
    node.type !== 'mdxJsxFlowElement' ||
    node.name !== 'FinanceView' ||
    node.children.length
  )
    return;
  const props: Record<string, string> = {};
  for (const attr of node.attributes) {
    if (
      attr.type !== 'mdxJsxAttribute' ||
      !['month', 'currency'].includes(attr.name) ||
      typeof attr.value !== 'string' ||
      Object.hasOwn(props, attr.name)
    )
      return;
    props[attr.name] = attr.value;
  }
  if (props.month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(props.month)) return;
  if (props.currency && !Object.hasOwn(CURRENCIES, props.currency)) return;
  return props;
}
export function setFinanceView(source: string, patch: Record<string, string>) {
  const tree = parseKnowledge(source);
  if (tree.children.length !== 1) throw Error('財務檢視來源無效');
  const previous = readFinanceView(tree.children[0]);
  if (!previous) throw Error('財務檢視來源無效');
  const props = { ...previous, ...patch };
  const result = `<FinanceView${props.month ? ` month="${props.month}"` : ''}${props.currency ? ` currency="${props.currency}"` : ''} />`;
  if (!readFinanceView(parseKnowledge(result).children[0]))
    throw Error('財務檢視設定無效');
  return { source: result, ...props };
}
