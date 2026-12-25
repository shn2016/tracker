export type PageSearchParams = Record<string, string | string[] | undefined>;

export function getSearchParam(params: PageSearchParams, key: string): string | undefined {
  const value = params[key];

  if (Array.isArray(value)) {
    return value[0];
  }

  return value;
}
