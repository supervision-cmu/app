/*
  =====================================================================
  SERVICE WORKER : permet d'ouvrir l'application SANS INTERNET
  =====================================================================
  Un « service worker » est un petit script que le navigateur garde en
  arrière-plan. Ici, il fait une seule chose : garder une copie des
  fichiers de l'application (HTML, CSS, JS, icônes) dans un « cache ».

  Stratégie utilisée (la plus simple et la plus robuste) :
    1. on répond TOUT DE SUITE avec la copie en cache (rapide, marche hors ligne) ;
    2. en même temps, si Internet est là, on télécharge la version à jour
       et on remplace la copie : la nouvelle version sera utilisée au
       prochain lancement de l'application.
    3. quand une nouvelle version est publiée (NOM_CACHE change), l'application
       le voit (app.js vérifie au retour sur l'application et toutes les 30 min),
       télécharge tous les fichiers puis affiche « Nouvelle version disponible ».

  Les fichiers sont toujours demandés au SERVEUR (« cache: 'reload' » / « 'no-cache' ») :
  GitHub Pages autorise le navigateur à garder une copie 10 minutes, ce qui
  pouvait faire installer une nouvelle version avec d'anciens fichiers.

  Les échanges avec le Google Sheet (requêtes POST vers script.google.com)
  ne passent PAS par ce cache.

  ⚠ Si vous AJOUTEZ un fichier à l'application, ajoutez-le aussi dans
    la liste FICHIERS ci-dessous, puis changez le numéro de NOM_CACHE.
  =====================================================================
*/

var NOM_CACHE = 'saisie-terrain-v1.45';

var FICHIERS = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/style.css',
  'js/config.js',
  'js/outils.js',
  'js/stockage.js',
  'js/serveur.js',
  'js/demo.js',
  'js/connexion.js',
  'js/synchronisation.js',
  'js/choix.js',
  'js/formulaire.js',
  'js/liste.js',
  'js/calcul-tableau-de-bord.js',
  'js/tableau-de-bord.js',
  'js/administration.js',
  'js/referentiels.js',
  'js/import.js',
  'js/app.js',
  'icones/icone-192.png',
  'icones/icone-512.png'
];

// 1. Installation : on met tous les fichiers en cache
self.addEventListener('install', function (evenement) {
  evenement.waitUntil(
    caches.open(NOM_CACHE).then(function (cache) {
      // cache: 'reload' : fichiers demandés au serveur, jamais à la mémoire du navigateur
      return cache.addAll(FICHIERS.map(function (f) { return new Request(f, { cache: 'reload' }); }));
    })
  );
  self.skipWaiting(); // la nouvelle version prend la main sans attendre
});

// 2. Activation : on supprime les anciens caches (anciennes versions)
self.addEventListener('activate', function (evenement) {
  evenement.waitUntil(
    caches.keys().then(function (noms) {
      return Promise.all(noms
        .filter(function (nom) { return nom !== NOM_CACHE; })
        .map(function (nom) { return caches.delete(nom); }));
    })
  );
  self.clients.claim();
});

// 3. Chaque fois que l'application demande un fichier
self.addEventListener('fetch', function (evenement) {
  var requete = evenement.request;

  // On ne s'occupe que des fichiers de l'application (GET, même site)
  if (requete.method !== 'GET' || new URL(requete.url).origin !== location.origin) {
    return; // le navigateur fait la requête normalement
  }

  evenement.respondWith(
    caches.open(NOM_CACHE).then(function (cache) {
      return cache.match(requete, { ignoreSearch: true }).then(function (copieEnCache) {
        // Téléchargement de la version à jour (en arrière-plan)
        // 'no-cache' : le navigateur demande au serveur si le fichier a changé (réponse courte s'il n'a pas changé)
        var telechargement = fetch(requete, { cache: 'no-cache' }).then(function (reponseReseau) {
          if (reponseReseau.ok) cache.put(requete, reponseReseau.clone());
          return reponseReseau;
        }).catch(function () {
          return copieEnCache; // pas d'Internet : tant pis, on garde la copie
        });
        // Réponse immédiate avec la copie si elle existe, sinon on attend le réseau
        return copieEnCache || telechargement;
      });
    })
  );
});
