import type { EffectParameter, ParameterLayoutEntry, ParameterSection } from '@sparkly/common';

type ParameterLayoutItem =
  | { key: string; param: EffectParameter }
  | { key: string; section: ParameterSection; parameters: EffectParameter[] };

export function resolveParameterLayout(
  parameters: EffectParameter[],
  layout: readonly ParameterLayoutEntry[]
): ParameterLayoutItem[] {
  const remaining = new Map(parameters.map((param) => [param.id, param]));
  const items: ParameterLayoutItem[] = [];

  function takeParameter(id: string) {
    const param = remaining.get(id);
    remaining.delete(id);
    return param;
  }

  for (const entry of layout) {
    if ('parameter' in entry) {
      const param = takeParameter(entry.parameter);
      if (param) items.push({ key: `param:${param.id}`, param });
    } else {
      const members = entry.parameters.map(takeParameter).filter((param) => param !== undefined);
      if (members.length) items.push({ key: `section:${entry.id}`, section: entry, parameters: members });
    }
  }

  for (const param of remaining.values()) {
    items.push({ key: `param:${param.id}`, param });
  }
  return items;
}
