# Sama Budget — Application de gestion financière personnelle

Application web full-stack permettant de suivre ses revenus, ses dépenses, son solde et d'analyser ses habitudes financières grâce à un tableau de bord.

Projet universitaire de Master 1 — Développement Web avec Angular.

## Fonctionnalités

- Authentification sécurisée (inscription, connexion, JWT)
- **Connexion avec Google**, en plus de l'e-mail et du mot de passe, avec association et dissociation depuis le profil
- Protection des routes : accès refusé aux pages privées sans connexion, et accès refusé à `/login`/`/register` si déjà connecté
- **Tableau de bord** : solde, revenus, dépenses, nombre de transactions, avec comparaison au mois précédent (pourcentage et tendance), graphiques (répartition par catégorie, évolution mensuelle)
- **Transactions** : CRUD complet, recherche, tri, pagination, filtres avancés (type, catégorie)
- **Catégories** : CRUD complet, recherche, pagination
- **Rapports** : page dédiée avec résumé par période, export des transactions en CSV, Excel et PDF (filtrable par mois et par type)
- **Profil** : modification des informations personnelles, changement de mot de passe, réinitialisation de toutes les transactions (zone dangereuse avec confirmation renforcée)
- Mode sombre persistant (conservé après rechargement)
- Interface entièrement responsive
- Page d'accueil (landing) avec présentation du projet et connexion/inscription en boîte de dialogue
- Notifications (toasts) de succès/erreur cohérentes sur toute l'application
- États de chargement et états vides sur toutes les pages
- Page 404 personnalisée

## Technologies

**Frontend**

- Angular 21 (Standalone Components, Signals, Reactive Forms)
- Angular Material
- Chart.js (ng2-charts)
- jsPDF + jspdf-autotable (export PDF)
- SheetJS / xlsx (export Excel)
- TypeScript, SCSS

**Backend**

- Node.js / Express.js
- TypeScript
- MongoDB (Mongoose) — hébergé sur MongoDB Atlas
- JWT (authentification)
- bcrypt (hachage des mots de passe)
- google-auth-library (vérification des jetons Google)

## Déploiement

- **Frontend** : Vercel
- **Backend** : Render
- **Base de données** : MongoDB Atlas

## Architecture

### Frontend

```
frontend/src/
├── index.html
├── main.ts
├── styles.scss
│
├── app/
│   ├── app.config.ts
│   ├── app.routes.ts
│   ├── app.ts / app.html / app.scss
│   │
│   ├── core/
│   │   ├── guards/          # auth-guard (routes privées), guest-guard (routes publiques)
│   │   ├── interceptors/    # Injection automatique du token JWT
│   │   └── services/        # auth, category, dashboard, notification, theme, transaction, user...
│   │
│   ├── features/
│   │   ├── auth/            # login, register
│   │   ├── landing/         # Page d'accueil + boîte de dialogue d'authentification
│   │   ├── dashboard/       # Statistiques, comparaison mensuelle et graphiques
│   │   ├── transactions/    # CRUD transactions, filtres, formulaire
│   │   ├── categories/      # CRUD catégories + formulaire
│   │   ├── reports/         # Résumé par période et export CSV/Excel/PDF
│   │   └── profile/         # Informations utilisateur, mot de passe, reset des transactions
│   │
│   ├── layout/
│   │   ├── header/          # Barre supérieure (branding, thème, déconnexion)
│   │   ├── sidebar/         # Navigation principale
│   │   └── main-layout/     # Structure englobant les pages privées
│   │
│   └── shared/
│       ├── models/               # Interfaces TypeScript (User, Category, Transaction)
│       ├── confirm-dialog/       # Dialogue de confirmation générique
│       ├── danger-confirm-dialog/# Dialogue de confirmation renforcée (saisie d'un mot-clé)
│       ├── empty-state/          # Composant d'état vide réutilisable
│       ├── loading-spinner/      # Composant de chargement réutilisable
│       └── not-found/            # Page 404
│
└── environments/
    └── environment.ts
```

### Backend

```
backend/src/
├── server.ts
├── config/
│   └── db.ts                # Connexion MongoDB Atlas
├── controllers/              # Logique métier (auth, users, transactions, categories, dashboard)
├── routes/                   # Définition des routes API
├── models/                   # Schémas Mongoose (User, Transaction, Category)
└── middlewares/
    └── authMiddleware.ts     # Vérification du token JWT
```

## Installation

### Prérequis

- Node.js (v22.12 ou supérieur)
- Un compte MongoDB Atlas (ou une instance MongoDB locale)

### Backend

```bash
cd backend
npm install
```

Créer un fichier `.env` à la racine de `backend/` :

```
PORT=5000
MONGO_URI=votre_chaine_de_connexion_mongodb
JWT_SECRET=votre_secret_jwt
# Récupération du mot de passe
RESEND_API_KEY=votre_cle_resend
FRONTEND_URL=http://localhost:4200
# Connexion Google : identifiant client OAuth (public, jamais le code secret)
GOOGLE_CLIENT_ID=votre_identifiant.apps.googleusercontent.com
# Facultatif : false ferme les nouvelles inscriptions Google, pas les connexions
# GOOGLE_SIGNUP_ENABLED=true
# Facultatif : nombre de proxys de confiance (1 par défaut sur Render, sinon 0)
# TRUST_PROXY=1
```

Lancer le serveur :

```bash
npm run dev
```

Le serveur démarre sur `http://localhost:5000`.

#### Développer sans toucher à la base de production

`npm run dev` utilise la base indiquée dans `.env`. Pour développer ou essayer une fonctionnalité sans risque :

```bash
npm run dev:local
```

Cette commande ne lit pas `.env` : elle démarre un MongoDB temporaire en mémoire, vide à chaque lancement, et n'envoie aucun e-mail.

### Tests du backend

```bash
cd backend
npm test
```

Les tests utilisent un MongoDB temporaire en mémoire (téléchargé au premier lancement) et ne lisent pas le fichier `.env`.

### Limitation des tentatives

| Route | Limite |
| --- | --- |
| Connexion (échecs) | 10 par compte et par IP, 50 par IP, sur 15 min |
| Inscription | 10 par IP et par heure |
| Connexion et inscription Google (réussites comprises) | 30 par IP sur 15 min |
| Mot de passe oublié | 3 par adresse et 10 par IP, par heure |
| Réinitialisation | 10 par IP sur 15 min |
| Profil, mot de passe, association et dissociation Google (échecs) | 10 par utilisateur sur 15 min |

Les compteurs sont gardés en mémoire : ils repartent à zéro au redémarrage et ne sont pas partagés entre plusieurs instances. Un stockage partagé serait nécessaire dans ce cas.

### Frontend

```bash
cd frontend
npm install
ng serve
```

L'application est accessible sur `http://localhost:4200`.

## Connexion avec Google

Le frontend affiche le bouton officiel de Google (Google Identity Services), qui fournit un jeton d'identité. Le backend en vérifie la signature, l'audience, l'émetteur, l'expiration et l'adresse confirmée, puis délivre le JWT habituel de l'application. Le code secret OAuth n'est utilisé nulle part.

### Règles

| Situation | Résultat |
| --- | --- |
| Compte Google déjà connu | Connexion, sans modifier le compte |
| Adresse déjà utilisée par un compte non associé | Refus (409) : jamais d'association automatique |
| Adresse libre | Création d'un compte Google, sans mot de passe |
| Association depuis le profil | Mot de passe actuel et jeton Google requis ; l'adresse Google peut être différente |
| Dissociation | Mot de passe actuel requis ; impossible si Google est le seul moyen de connexion |

Un compte créé avec Google ne peut ni changer d'adresse e-mail ni définir de mot de passe dans cette version.

### Configuration

1. Google Cloud, identifiant client OAuth de type « Application Web », **origines JavaScript autorisées** : `https://sama-budget-app.vercel.app`, `http://localhost:4200` et `http://localhost`. Aucune URI de redirection n'est nécessaire.
2. Backend : variable `GOOGLE_CLIENT_ID`. Sans elle, la route répond 503 et le reste fonctionne normalement.
3. Frontend : `googleClientId` dans `src/environments/` (même valeur). Vide, les éléments Google sont masqués.

### Mise en production et retour arrière

- Déployer le backend et sa variable `GOOGLE_CLIENT_ID` **avant** le frontend.
- Pour arrêter les nouvelles inscriptions Google : `GOOGLE_SIGNUP_ENABLED=false`. Les comptes existants continuent de se connecter.
- Dès qu'un compte Google sans mot de passe existe, ne plus supprimer `GOOGLE_CLIENT_ID`, ne plus changer de projet Google, et ne jamais revenir à une version du backend sans `POST /api/auth/google` ni à une version du frontend sans le bouton : ces utilisateurs ne pourraient plus se connecter.

## API — Endpoints principaux

| Méthode             | Route                         | Description                                                                                       |
| ------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------- |
| POST                | `/api/auth/register`          | Inscription                                                                                       |
| POST                | `/api/auth/login`             | Connexion                                                                                         |
| POST                | `/api/auth/google`            | Connexion ou inscription avec Google                                                              |
| GET                 | `/api/users/profile`          | Récupérer le profil                                                                               |
| PUT                 | `/api/users/profile`          | Modifier le profil                                                                                |
| PUT                 | `/api/users/change-password`  | Changer le mot de passe                                                                           |
| POST/DELETE         | `/api/users/google/link`      | Associer ou dissocier un compte Google                                                            |
| GET/POST/PUT/DELETE | `/api/transactions`           | CRUD transactions (avec filtres `search`, `type`, `category`, `sortBy`, `order`, `page`, `limit`) |
| DELETE              | `/api/transactions/reset-all` | Supprimer toutes les transactions                                                                 |
| GET/POST/PUT/DELETE | `/api/categories`             | CRUD catégories                                                                                   |
| GET                 | `/api/dashboard/stats`        | Statistiques du tableau de bord (dont comparaison au mois précédent)                              |

Toutes les routes (sauf `/auth`) nécessitent un token JWT dans le header `Authorization: Bearer <token>`.

## Auteur

Demba Faye
