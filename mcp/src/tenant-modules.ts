export function parseTenantModules(value: unknown): string[] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Invalid tenant modules response');
  }
  const modules = (value as { modules?: unknown }).modules;
  if (!Array.isArray(modules) || modules.some((module) => typeof module !== 'string')) {
    throw new Error('Invalid tenant modules response');
  }
  return modules;
}
