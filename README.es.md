# Render Network Topology

[简体中文](README.md) | [English](README.en.md) | [Français](README.fr.md) | **Español**

Una habilidad portátil de topología de red para usuarios y agentes de IA. Genera archivos HTML autónomos que funcionan sin conexión, con iconos vectoriales, temas claro y oscuro, edición del diseño y exportación a SVG, PNG y JSON. El HTML generado no necesita conexión a la red ni instalación de paquetes.

**[3.1.0 Astra](https://github.com/Peytonlukm/render-network-topology-skill/releases/tag/v3.1.0)** · [Descargar la habilidad](https://github.com/Peytonlukm/render-network-topology-skill/releases/download/v3.1.0/render-network-topology-v3.1.0.zip) · [Panel sin conexión](https://github.com/Peytonlukm/render-network-topology-skill/releases/download/v3.1.0/Topo-Workbench-v3.1.0.html) · [Paleta de iconos](https://github.com/Peytonlukm/render-network-topology-skill/releases/download/v3.1.0/Topo-Icons-v3.1.0.html) · [Notas de la versión](CHANGELOG.md)

Los 33 tipos de dispositivos del panel admiten iconos con relieve (A) o de dos tonos (B). Personaliza los colores principales y de acento de todo el diagrama o de un dispositivo en modo de edición. El motor de Python añade 51 tipos, para un total de 168 archivos SVG.

![Red en anillo con sitios externos](examples/v2-mixed-ring-light.png)

*Diagrama de ejemplo; sus etiquetas están en chino.*

## Inicio rápido

Descarga y descomprime la carpeta completa de la habilidad y utiliza `SKILL.md` con un agente compatible con habilidades. También puedes ejecutar las herramientas directamente desde una terminal, sin depender de un entorno anfitrión ni de un directorio local concreto. La generación V2 requiere Node.js; la representación de modelos anteriores requiere Python 3.10 o posterior. Ejecuta los comandos desde la carpeta de la habilidad.

```sh
node tools/build_topology_v2_design.js --output outputs/samples
node tools/build_topology_v2_design.js --model examples/v2-minimal.json --output outputs/my-topology
```

Abre `index.html` en la carpeta de salida. Incluye todos los recursos necesarios y puede copiarse a otro equipo para usarlo sin conexión. También puedes colocar la carpeta de la habilidad en el directorio de habilidades de tu agente. La información de interfaz para Codex está en `agents/openai.yaml`; otros agentes pueden leer `SKILL.md` directamente.

## Funcionalidades

- Ocho tipos de composición: jerárquica, en estrella, de doble centro, en anillo, en cuadrícula, de regiones anidadas, de carriles y de mapas de capacidades sin conexiones. Se pueden combinar anillos, sitios, regiones y equipos.
- Las conexiones expresan relaciones físicas, lógicas y de gestión, así como funciones principal/reserva y estados de fallo. Los estilos incluyen líneas ortogonales redondeadas, líneas rectas, curvas, conductos, rutas de servicio multicolor y paquetes ilustrativos.
- Seis paletas de iconos: azul océano, verde azulado, violeta, cobre cálido, grafito y multicolor por categoría. Elige una paleta predeterminada para el diagrama y asigna otra a los equipos seleccionados o restablece la herencia. Todas las paletas admiten ambos temas.
- Edita sin conexión posiciones, etiquetas, regiones, anillos, puntos de unión y puntos de control de líneas. Usa ajuste ligero, bloqueo, deshacer y rehacer; guarda HTML editable y modelos completos, e importa modelos con validación.
- La alineación de los equipos sigue el disco del icono, independientemente de la longitud de la etiqueta. Los segmentos de un anillo comparten una misma elipse; las ramas externas tienen puntos de unión independientes.

Los diagramas son estáticos de forma predeterminada. La animación de servicios es ilustrativa: los colores, grosores y cantidades de paquetes no representan mediciones. El editor modifica el diseño y las paletas; para añadir o eliminar equipos y enlaces reales, edita el modelo JSON. Las coordenadas de los ejemplos se han definido manualmente; no se ofrece una disposición automática general.

## Modelos, norma y verificación

[Formato V2 y edición](references/topology-v2-design.md) · [Iconos y paletas](references/icon-catalog.md) · [Norma de diseño](references/topology-design-standard.md) · [Entrada de la habilidad](SKILL.md)

```sh
node tools/verify_topology_v2_ring.js
node tools/verify_topology_v2_editor.js
node tools/verify_topology_v2_snapping.js
node tools/verify_topology_v2_palettes.js
node tools/verify_topology_v2_standard.js
python tools/verify_generic_package.py
```

Primero genera el conjunto de ejemplos en la ruta predeterminada (`node tools/build_topology_v2_design.js`) y después ejecuta las verificaciones. Los scripts de verificación en el navegador requieren además `agent-browser` instalado y un navegador Chromium disponible; ninguno de ellos es necesario para generar o utilizar el HTML.

El modelo anterior de Python también admite paletas globales, edición del diseño y exportación:

```sh
python scripts/render_topology.py examples/network-topology.json --output outputs/legacy.html
```

## Licencia

La [licencia de la habilidad](LICENSE) permite usar, modificar y compartir gratuitamente las versiones original y modificada, así como entregar topologías comercialmente y ofrecer servicios alojados de pago. La distribución de pago o reventa de la habilidad original o modificada requiere autorización por escrito. Los derechos válidos concedidos bajo una licencia anterior no se revocan automáticamente al actualizarla. Consulta la licencia completa para conocer los detalles. IBM Plex Sans se rige por separado por la [SIL OFL 1.1](assets/fonts/IBMPlexSans-LICENSE.txt).
