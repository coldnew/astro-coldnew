export type TestCase = {
  id: string;
  name: string;
  input: string;
  expected: string;
  actual?: string;
};

/**
 * Normalizes an output string for comparison:
 * Handles JSON normalization (e.g. `[0, 1]` equals `[0,1]`),
 * trimmed strings, and case-insensitive booleans.
 */
export function compareOutputs(expected: string, actual: string): boolean {
  const expTrim = expected.trim();
  const actTrim = actual.trim();

  if (expTrim === actTrim) return true;

  // Try JSON comparison
  try {
    const expJson = JSON.parse(expTrim);
    const actJson = JSON.parse(actTrim);
    if (JSON.stringify(expJson) === JSON.stringify(actJson)) {
      return true;
    }
  } catch {
    // Not valid JSON, continue with text normalization
  }

  // Boolean normalization: "true" === "True", "false" === "False"
  if (
    expTrim.toLowerCase() === actTrim.toLowerCase() &&
    (expTrim.toLowerCase() === 'true' || expTrim.toLowerCase() === 'false')
  ) {
    return true;
  }

  // Whitespace-normalized text comparison
  const expNorm = expTrim.replace(/\s+/g, ' ');
  const actNorm = actTrim.replace(/\s+/g, ' ');
  return expNorm === actNorm;
}

/**
 * Extracts Example test cases from LeetCode problem Markdown description.
 */
export function extractTestCasesFromMarkdown(markdown: string): TestCase[] {
  if (!markdown) return [];

  const testCases: TestCase[] = [];
  // Match patterns like:
  // Example 1:
  // Input: nums = [2,7,11,15], target = 9
  // Output: [0,1]
  // With or without backticks or bold formatting
  const exampleRegex =
    /(?:(?:Example|\*\*Example|###\s*Example)\s*(\d+)[:*]*)([\s\S]*?)(?=(?:(?:Example|\*\*Example|###\s*Example)\s*\d+[:*]*|Constraints:|\*\*Constraints:|$))/gi;

  for (const match of markdown.matchAll(exampleRegex)) {
    const num = match[1];
    const body = match[2];

    const inputMatch = body.match(
      /Input:\s*([^\n]+(?:\n(?!\s*(?:Output|Explanation):)[^\n]+)*)/i
    );
    const outputMatch = body.match(/Output:\s*([^\n]+)/i);

    if (inputMatch && outputMatch) {
      const cleanMarkdown = (value: string) =>
        value.replace(/`/g, '').replace(/\*/g, '').trim();
      const cleanInput = cleanMarkdown(inputMatch[1]);
      const cleanOutput = cleanMarkdown(outputMatch[1]);

      testCases.push({
        id: `case-${num}`,
        name: `範例 ${num}`,
        input: cleanInput,
        expected: cleanOutput,
      });
    }
  }

  return testCases;
}
