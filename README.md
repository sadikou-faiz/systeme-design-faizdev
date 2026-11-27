# Système design FaizDev : schémas animés

Ce dépôt accompagne ma formation vidéo sur le system design : comment une application passe d'un seul serveur à une vraie architecture (HTTP, DNS, API REST, scalabilité, load balancer, stateless, base de données, cache, CDN, asynchrone, compromis).

Chaque schéma de la vidéo a sa démo animée, qui se déroule étape par étape, en avant comme en arrière.

## Lancer

Il faut Node.js 22 ou plus.

```
npm install
npm start
```

L'application s'ouvre sur http://localhost:5200. Sous Windows, `lancer.bat` fait tout.

## Démos

- Load Balancer
- Stateless (sessions)
- Base de données (index)
- Cache
- Asynchrone (file d'attente)
- Cas pratique : le raccourcisseur de liens

## Touches

- Flèche droite : étape suivante
- Flèche gauche : étape précédente
- Espace : lecture automatique ou pause
- Début et Fin : première et dernière étape
- Flèches haut et bas : vitesse
- Échap : retour au menu

Le lecteur visible (phrase de l'étape, lecture, pause, progression) s'active depuis le menu.
- Chiffres : ouvrir un schéma depuis le menu (0 pour le dixième)
