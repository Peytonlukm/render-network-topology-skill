# Render Network Topology

[简体中文](README.md) | [English](README.en.md) | **Français** | [Español](README.es.md)

Une compétence portable de topologie réseau pour les utilisateurs et les agents IA. Elle produit un fichier HTML autonome utilisable hors ligne, avec des icônes vectorielles, des thèmes clair et sombre, l'édition de la mise en page et l'export SVG, PNG et JSON. Le fichier HTML généré ne nécessite ni connexion réseau ni installation de paquets.

**[3.1.0 Astra](https://github.com/Peytonlukm/render-network-topology-skill/releases/tag/v3.1.0)** · [Télécharger la compétence](https://github.com/Peytonlukm/render-network-topology-skill/releases/download/v3.1.0/render-network-topology-v3.1.0.zip) · [Atelier hors ligne](https://github.com/Peytonlukm/render-network-topology-skill/releases/download/v3.1.0/Topo-Workbench-v3.1.0.html) · [Palette d’icônes](https://github.com/Peytonlukm/render-network-topology-skill/releases/download/v3.1.0/Topo-Icons-v3.1.0.html) · [Notes de version](CHANGELOG.md)

Les 33 types d’équipements de l’atelier sont proposés en relief (A) ou en deux tons (B). Modifiez les couleurs principales et d’accent du schéma ou d’un équipement en mode édition. Le moteur Python ajoute 51 types, soit 168 fichiers SVG au total.

![Réseau en anneau avec sites externes](examples/v2-mixed-ring-light.png)

*Exemple de diagramme ; ses libellés sont en chinois.*

## Démarrage rapide

Téléchargez et décompressez le dossier complet de la compétence, puis utilisez `SKILL.md` avec un agent prenant en charge les compétences. Les outils peuvent aussi être exécutés directement dans un terminal, sans hôte ni répertoire local particulier. La génération V2 nécessite Node.js ; le rendu des anciens modèles nécessite Python 3.10 ou une version ultérieure. Exécutez les commandes depuis le dossier de la compétence.

```sh
node tools/build_topology_v2_design.js --output outputs/samples
node tools/build_topology_v2_design.js --model examples/v2-minimal.json --output outputs/my-topology
```

Ouvrez `index.html` dans le dossier de sortie. Ce fichier contient toutes les ressources nécessaires et peut être copié sur un autre ordinateur pour une utilisation hors ligne. Vous pouvez également placer le dossier de la compétence dans le répertoire de compétences de votre agent. Les informations d'interface Codex se trouvent dans `agents/openai.yaml` ; les autres agents peuvent lire directement `SKILL.md`.

## Fonctionnalités

- Huit types de composition : hiérarchique, en étoile, à deux centres, en anneau, en grille, en régions imbriquées, en couloirs et en carte de capacités sans liaisons. Les anneaux, sites, régions et équipements peuvent être combinés.
- Les liaisons expriment les relations physiques, logiques et de gestion, ainsi que les rôles principal/secours et les états de panne. Les styles comprennent des lignes orthogonales arrondies, des lignes droites, des courbes, des conduits, des parcours de service multicolores et des paquets illustratifs.
- Six palettes d'icônes : bleu océan, bleu-vert, violet, cuivre chaud, graphite et multicolore par catégorie. Choisissez une palette par défaut pour le diagramme, puis attribuez une palette propre aux équipements sélectionnés ou rétablissez l'héritage. Chaque palette est adaptée aux deux thèmes.
- Modifiez hors ligne les positions, libellés, régions, anneaux, points de jonction et points de contrôle des lignes. Utilisez l'aimantation légère, le verrouillage et les fonctions d'annulation et de rétablissement ; enregistrez le HTML modifiable et les modèles complets, puis importez les modèles avec validation.
- L'alignement des équipements suit le disque de l'icône, indépendamment de la longueur des libellés. Les segments d'un anneau partagent une même ellipse ; les branches externes possèdent des points de jonction distincts.

Les diagrammes sont statiques par défaut. L'animation des services est illustrative : les couleurs, les épaisseurs et le nombre de paquets ne représentent pas des mesures. L'éditeur modifie la mise en page et les palettes ; pour ajouter ou supprimer des équipements ou des liaisons réels, modifiez le modèle JSON. Les coordonnées des exemples sont définies manuellement ; aucune disposition automatique générale n'est annoncée.

## Modèles, norme et vérification

[Format V2 et édition](references/topology-v2-design.md) · [Icônes et palettes](references/icon-catalog.md) · [Norme de conception](references/topology-design-standard.md) · [Point d'entrée de la compétence](SKILL.md)

```sh
node tools/verify_topology_v2_ring.js
node tools/verify_topology_v2_editor.js
node tools/verify_topology_v2_snapping.js
node tools/verify_topology_v2_palettes.js
node tools/verify_topology_v2_standard.js
python tools/verify_generic_package.py
```

Générez d'abord le recueil d'exemples dans le chemin par défaut (`node tools/build_topology_v2_design.js`), puis lancez les vérifications. Les scripts de vérification dans le navigateur nécessitent en plus `agent-browser` et un navigateur Chromium disponible ; ils ne sont pas nécessaires pour générer ou utiliser le HTML.

L'ancien modèle Python prend également en charge les palettes globales, l'édition de la mise en page et l'export :

```sh
python scripts/render_topology.py examples/network-topology.json --output outputs/legacy.html
```

## Licence

La [licence de la compétence](LICENSE) autorise l'utilisation, la modification et le partage gratuit des versions originale et modifiée, ainsi que la livraison commerciale de topologies et les services hébergés payants. La distribution payante ou la revente de la compétence originale ou modifiée nécessite une autorisation écrite. Les droits valides déjà accordés par une licence antérieure ne sont pas automatiquement révoqués lors d'une mise à jour. Consultez le texte intégral pour les détails. IBM Plex Sans est soumis séparément à la [SIL OFL 1.1](assets/fonts/IBMPlexSans-LICENSE.txt).
