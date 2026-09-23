export type KnowledgeConnectorType = 'sharepoint' | 'onedrive' | 'gdrive' | 'notion' | 'confluence';

const REQUIRED_ENV: Record<KnowledgeConnectorType, readonly string[]> = {
  sharepoint: ['MICROSOFT_CLIENT_ID', 'MICROSOFT_CLIENT_SECRET', 'MICROSOFT_TENANT_ID'],
  onedrive: ['MICROSOFT_CLIENT_ID', 'MICROSOFT_CLIENT_SECRET', 'MICROSOFT_TENANT_ID'],
  gdrive: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
  notion: ['NOTION_CLIENT_ID', 'NOTION_CLIENT_SECRET'],
  confluence: ['ATLASSIAN_CLIENT_ID', 'ATLASSIAN_CLIENT_SECRET'],
};

export function connectorConfigured(type: KnowledgeConnectorType): boolean {
  return REQUIRED_ENV[type].every((name) => Boolean(process.env[name]?.trim()));
}

export function connectorConfigurationSummary(): Record<KnowledgeConnectorType, boolean> {
  return {
    sharepoint: connectorConfigured('sharepoint'),
    onedrive: connectorConfigured('onedrive'),
    gdrive: connectorConfigured('gdrive'),
    notion: connectorConfigured('notion'),
    confluence: connectorConfigured('confluence'),
  };
}
