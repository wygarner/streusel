export const PROMPTS_DIR: string;
export const GENERATED_FILE: string;
export function constantName(relPath: string): string;
export function expand(file: string, root?: string, stack?: string[]): string;
export function compilePrompts(root?: string): string;
