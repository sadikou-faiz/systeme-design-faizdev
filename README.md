# Système design FaizDev : schémas animés

Ce dépôt accompagne ma formation vidéo sur le system design : comment une application passe d'un seul serveur à une vraie architecture (HTTP, DNS, API REST, scalabilité, load balancer, stateless, base de données, cache, CDN, asynchrone, compromis).

Chaque schéma de la vidéo a sa démo animée, branchée sur de vrais serveurs locaux.

## Lancer

Il faut Node.js 22 ou plus.

```
npm install
npm start
```

L'application s'ouvre sur http://localhost:5200. Pour la démo asynchrone, lance aussi `npm run worker` dans un second terminal. Sous Windows, `lancer.bat` fait tout.

## Démos

- Load Balancer
- Stateless (sessions)
- Base de données (index)
- Cache
- Asynchrone (file d'attente)
- Cas pratique : le raccourcisseur de liens

## Touches

Par défaut, les démos avancent pas à pas : après chaque trajet, les chevrons attendent devant le bloc suivant.

- Flèche droite : étape suivante
- Espace : bascule entre pas à pas et lecture continue
- Flèches haut et bas : vitesse
- Échap : retour au menu
- Chiffres : ouvrir un schéma depuis le menu (0 pour le dixième)
