# Modelo de privacidad

## Principio
**Los datos personales viven solo en tu navegador.** La herramienta es código; los datos no forman parte del repositorio.

## Garantías técnicas
1. **Sin servidor**: la app es estática. No hay API, base de datos remota, analítica ni fuentes/CDN externos.
2. **CSP estricta** (`default-src 'self'; connect-src 'self'`): el navegador bloquea cualquier petición a otro dominio aunque hubiera un bug.
3. **Cifrado en reposo** (opcional, recomendado): AES-256-GCM, clave derivada de tu frase con PBKDF2-SHA256 × 600 000. La frase no se guarda: si la pierdes, los datos son irrecuperables.
4. **Enlaces externos** (FamilySearch, PARES…) se abren con `rel="noreferrer"` y la app nunca les envía datos: eres tú quien busca.
5. **Git**: `.gitignore` excluye copias de seguridad (`*.raices.json`, `*.ged`, `data/`, `private/`).

## Lo que la app NO puede proteger
- Un equipo comprometido (malware, alguien con tu sesión abierta).
- Lo que tú escribas en servicios externos (buscadores, webs genealógicas, chats de IA en la nube).

## Sobre asistentes de IA
- Un asistente en la nube (como el que construyó esta herramienta) procesa los mensajes en servidores del proveedor. **No introduzcas datos personales en chats en la nube** si no quieres que salgan de tu equipo.
- Para análisis asistido con datos reales, la iteración I3 integrará un **modelo local vía Ollama** (`localhost:11434`), de forma que nada salga del dispositivo.
