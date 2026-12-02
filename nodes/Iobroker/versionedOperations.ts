import type { INodeTypeDescription } from 'n8n-workflow';

/** Preserve v1 `type` fields while showing the same fields for the v2 `operation` selector. */
export function addVersionedOperationProperties(description: INodeTypeDescription): void {
  for (const property of [...description.properties]) {
    const show = property.displayOptions?.show;
    if (!show || !('type' in show)) continue;
    const { type, ...otherConditions } = show;
    property.displayOptions = {
      ...property.displayOptions,
      show: { ...show, '@version': [1] },
    };
    description.properties.push({
      ...property,
      displayOptions: {
        ...property.displayOptions,
        show: { ...otherConditions, operation: type, '@version': [2] },
      },
    });
  }
}
