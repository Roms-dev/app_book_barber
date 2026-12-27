# Réservation Benjamin

Application de réservation Next.js pour deux prestations : coupe (10 €) et coupe + barbe (15 €). Le paiement se fait en espèces sur place. Supabase stocke le planning et les rendez-vous ; Vercel héberge le site.

## Lancer le projet

```powershell
npm install
Copy-Item .env.example .env.local
npm run dev
```

Complétez `.env.local` avec l’URL, la clé publique et l’adresse e-mail du compte Auth Supabase du coiffeur. L’identifiant saisi sur `/admin` sera `benjamin` et sera associé à cette adresse. La clé `service_role` est strictement réservée au flux calendrier exécuté côté serveur : ne la mettez jamais dans une variable `NEXT_PUBLIC_*` ni dans le code client.

## Configurer Supabase

1. Créez un projet Supabase, de préférence dans une région européenne proche des utilisateurs.
2. Dans **SQL Editor**, ouvrez [supabase/schema.sql](./supabase/schema.sql), collez son contenu et exécutez-le une seule fois.
3. Dans **Authentication → Users**, créez l’utilisateur du coiffeur avec son adresse e-mail et son mot de passe. Copiez son UUID.
4. Dans le SQL Editor, associez ce compte à l’espace coiffeur (remplacez l’UUID) :

   ```sql
   insert into public.owners (user_id)
   values ('UUID-DE-L-UTILISATEUR');
   ```

5. Dans **Project Settings → API** (ou **API Keys**), récupérez le Project URL, la clé publique `publishable` (ou `anon`) et la clé `service_role`/`secret`. Générez un secret privé pour le flux calendrier avec `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`, puis complétez `.env.local` :

   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_xxxx
   NEXT_PUBLIC_BARBER_LOGIN_EMAIL=adresse-utilisee-pour-le-compte-auth-du-coiffeur
   SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
   CALENDAR_FEED_TOKEN=the-64-character-random-secret
   ```

6. Dans **Authentication → URL Configuration**, indiquez l’URL de production du site comme **Site URL** après le premier déploiement.
7. Redémarrez `npm run dev`. Ouvrez `/admin`, connectez-vous avec `benjamin` et le mot de passe provisoire choisi lors de la création du compte Supabase. Dans l’espace coiffeur, ouvrez **Changer le mot de passe** et définissez un mot de passe privé d’au moins 12 caractères. Ajoutez ensuite les plages horaires ouvertes ; les semaines se gèrent en ajoutant/supprimant leurs disponibilités.

Les politiques RLS protègent les coordonnées : un visiteur ne voit que les horaires libres et ne peut créer un rendez-vous qu’en passant par la fonction de réservation vérifiée par la base. Seul le compte déclaré dans `owners` peut lire les rendez-vous ou modifier le planning.

## Publier sur GitHub puis Vercel

1. Créez un dépôt GitHub vide, puis depuis le dossier du projet :

   ```powershell
   git init
   git add .
   git commit -m "Première version de l'application de réservation"
   git branch -M main
   git remote add origin https://github.com/VOTRE-COMPTE/VOTRE-DEPOT.git
   git push -u origin main
   ```

2. Sur Vercel, choisissez **Add New → Project**, importez le dépôt GitHub et gardez les réglages Next.js détectés automatiquement.
3. Dans **Project Settings → Environment Variables**, ajoutez `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_BARBER_LOGIN_EMAIL`, `SUPABASE_SERVICE_ROLE_KEY` et `CALENDAR_FEED_TOKEN`. Les variables `NEXT_PUBLIC_*` sont incluses dans l’application publique : l’adresse e-mail n’est pas un secret. Limitez les deux secrets privés à **Production** et ne les partagez pas.
4. Déployez. Chaque push sur `main` déclenchera ensuite un nouveau déploiement.
5. Dans **Supabase → Authentication → URL Configuration**, remplacez **Site URL** par le domaine Vercel attribué au projet (par exemple `https://votre-projet.vercel.app`).

## Limites de cette première version

- Après déploiement, le coiffeur peut s’abonner depuis l’iPhone au calendrier en lecture seule à l’adresse `https://votre-projet.vercel.app/api/calendar/CALENDAR_FEED_TOKEN` (remplacer les deux valeurs). Sur iPhone : **Réglages → Apps → Calendrier → Comptes → Ajouter un compte → Autre → Ajouter un calendrier avec abonnement**. Gardez cette URL secrète comme un mot de passe ; elle donne accès aux noms et téléphones des clients. Pour la révoquer, remplacez `CALENDAR_FEED_TOKEN` dans Vercel et redéployez.
- Le flux calendrier se synchronise selon la fréquence choisie par iOS, pas instantanément. Une alerte d’une heure est incluse dans les événements, mais son déclenchement dépend des réglages iOS et de la synchronisation du calendrier. Le client peut aussi télécharger un fichier `.ics` après sa réservation et confirmer son ajout dans son propre calendrier.
- Il n’y a pas de notification e-mail ou SMS envoyée au coiffeur. Le flux iPhone fournit un calendrier avec alerte, mais une notification immédiate nécessiterait un fournisseur externe (e-mail/SMS) et sa configuration.
- Les créneaux sont définis par plages horaires datées et découpés en départs de 30 minutes. Une coupe dure 30 minutes et une coupe + barbe 45 minutes.
- Les dates et heures du formulaire suivent le fuseau horaire de l’appareil qui les saisit. Utilisez le fuseau horaire local du salon pour gérer le planning.
- Ne choisissez pas `admin` comme mot de passe provisoire : toute personne qui le devinerait pourrait ouvrir l’espace coiffeur. Choisissez un mot de passe provisoire unique, transmettez-le directement à Benjamin, puis changez-le dès sa première connexion.
