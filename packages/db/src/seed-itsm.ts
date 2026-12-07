/**
 * ITSM demo data for db:seed (pure data, no DB access). seed.ts inserts these rows
 * idempotently by natural key (asset: tenant+name, ticket: tenant+title).
 * All names are fictitious. ticket_number is assigned by a DB trigger.
 */
export interface SeedAsset {
  name: string;
  type: 'laptop' | 'server' | 'network' | 'software' | 'other';
  serialNumber: string;
  status: 'active' | 'in_repair' | 'retired';
  assignedTo: string | null;
}

export interface SeedTicket {
  title: string;
  description: string;
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  priority: 'low' | 'medium' | 'high' | 'critical';
}

export interface ItsmSeed {
  assets: SeedAsset[];
  tickets: SeedTicket[];
}

export const ITSM_SEED: ItsmSeed = {
  assets: [
    { name: 'Laptop Finanzas 01', type: 'laptop', serialNumber: 'DEMO-LT-0001', status: 'active', assignedTo: 'Elena Vogel' },
    { name: 'Servidor de ficheros', type: 'server', serialNumber: 'DEMO-SV-0002', status: 'active', assignedTo: null },
    { name: 'Switch planta 2', type: 'network', serialNumber: 'DEMO-NW-0003', status: 'in_repair', assignedTo: null },
    { name: 'Licencias Microsoft 365 (25)', type: 'software', serialNumber: 'DEMO-SW-0004', status: 'active', assignedTo: null },
  ],
  tickets: [
    { title: 'No funciona la impresora de recepción', description: 'Atascos repetidos desde esta mañana.', status: 'open', priority: 'low' },
    { title: 'Correo lento en Outlook', description: 'Varios usuarios de Finanzas reportan retrasos de más de un minuto.', status: 'in_progress', priority: 'medium' },
    { title: 'Caída de VPN para equipo remoto', description: 'Los usuarios remotos no pueden conectarse desde las 08:30.', status: 'open', priority: 'critical' },
    { title: 'Alta de nuevo empleado', description: 'Crear cuenta, buzón y acceso a carpetas compartidas.', status: 'resolved', priority: 'medium' },
    { title: 'Renovar certificado del servidor web', description: 'El certificado caduca en 10 días.', status: 'in_progress', priority: 'high' },
  ],
};
