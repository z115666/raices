// Catálogo de repositorios. La app no consulta ninguno: solo enlaza (rel=noreferrer).
export const REPOSITORIES = [
  { group: 'Gratuitos imprescindibles', items: [
    { name: 'FamilySearch', url: 'https://www.familysearch.org/search/', desc: 'Registros parroquiales y civiles digitalizados de todo el mundo. Requiere cuenta gratuita.' },
    { name: 'PARES (Portal de Archivos Españoles)', url: 'https://pares.mcu.es/', desc: 'Archivos estatales: Catastro de Ensenada, pleitos, Real Chancillería, militares, emigración.' },
    { name: 'Movimientos Migratorios Iberoamericanos', url: 'https://pares.mcu.es/MovimientosMigratorios/', desc: 'Pasaportes y emigración a América (s. XIX-XX).' },
    { name: 'Geneanet', url: 'https://www.geneanet.org/', desc: 'Árboles de otros usuarios e índices; útil para cruzar ramas.' },
    { name: 'Hemeroteca Digital BNE', url: 'https://hemerotecadigital.bne.es/', desc: 'Prensa histórica: esquelas, noticias locales, quintas.' },
    { name: 'Biblioteca Virtual de Prensa Histórica', url: 'https://prensahistorica.mcu.es/', desc: 'Prensa local y boletines provinciales.' },
  ]},
  { group: 'Registros oficiales (España)', items: [
    { name: 'Registro Civil (certificados)', url: 'https://www.mjusticia.gob.es/es/ciudadania/tramites', desc: 'Nacimiento, matrimonio y defunción desde 1871. Solicitud de certificados literales.' },
    { name: 'Archivos diocesanos', url: 'https://www.conferenciaepiscopal.es/', desc: 'Libros sacramentales antes de 1871 (bautismo, matrimonio, defunción). Contactar diócesis.' },
    { name: 'Archivos Históricos Provinciales', url: 'https://www.cultura.gob.es/cultura/areas/archivos/mc/archivos.html', desc: 'Protocolos notariales, padrones, catastros.' },
    { name: 'Archivo General Militar (Segovia/Guadalajara)', url: 'https://www.defensa.gob.es/portalcultura/archivos/', desc: 'Hojas de servicio y expedientes de quintas.' },
    { name: 'Víctimas Guerra Civil y represión', url: 'https://victimasdeladictadura.es/', desc: 'Bases de datos de memoria histórica.' },
  ]},
  { group: 'De pago / mixtos', items: [
    { name: 'MyHeritage', url: 'https://www.myheritage.es/', desc: 'Coincidencias automáticas, registros indexados, ADN.' },
    { name: 'Ancestry', url: 'https://www.ancestry.es/', desc: 'Fuerte en EE. UU., Reino Unido y emigración.' },
    { name: 'Findmypast', url: 'https://www.findmypast.es/', desc: 'Reino Unido e Irlanda.' },
  ]},
  { group: 'Emigración y América', items: [
    { name: 'Ellis Island / Statue of Liberty Foundation', url: 'https://heritage.statueofliberty.org/', desc: 'Llegadas a Nueva York 1892-1957.' },
    { name: 'CEMLA (Argentina)', url: 'https://cemla.com/', desc: 'Llegadas de inmigrantes a Argentina.' },
    { name: 'Archivo General de la Nación (México)', url: 'https://www.gob.mx/agn', desc: 'Registros coloniales y migratorios.' },
  ]},
  { group: 'Herramientas', items: [
    { name: 'Gramps (software libre)', url: 'https://gramps-project.org/', desc: 'Programa de escritorio para árboles complejos; importa el GEDCOM de esta app.' },
    { name: 'Ollama (IA local)', url: 'https://ollama.com/', desc: 'Modelos de lenguaje en tu equipo, sin enviar datos fuera (iteración I3).' },
  ]},
];

export const SOURCE_TYPES = [
  'Partida de bautismo', 'Partida de matrimonio', 'Partida de defunción',
  'Acta de nacimiento (Registro Civil)', 'Acta de matrimonio (Registro Civil)', 'Acta de defunción (Registro Civil)',
  'Padrón / Censo', 'Catastro', 'Protocolo notarial', 'Expediente militar / Quintas',
  'Pasaporte / Emigración', 'Prensa / Esquela', 'Fotografía / Documento familiar', 'Testimonio oral', 'Árbol de terceros', 'Otro',
];
