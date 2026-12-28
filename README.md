# Réservation Benjamin

Application de réservation Next.js : coupe (10 €) et coupe + barbe (15 €), paiement en espèces. Supabase stocke le planning et les réservations ; Vercel héberge le site.

## Utilisation

- Page publique : `/`
- Espace coiffeur : `/admin`
- Statistiques du coiffeur : `/admin/statistiques`
- Identifiant coiffeur : `benjamin`
- Le mot de passe est celui du compte Auth créé dans Supabase. Il peut être changé dans l’espace coiffeur.

## Configuration initiale (une seule fois)

Le projet contient déjà l’URL Supabase, la clé **publishable** (publique) et l’adresse du compte dans `src/lib/supabase.ts`. Aucun fichier `.env` ni variable Vercel n’est nécessaire pour le fonctionnement courant de la réservation ; les variables Vercel décrites dans la section des notifications sont nécessaires uniquement pour activer les e-mails. La clé `publishable` est destinée à l’application cliente ; la sécurité des rendez-vous est assurée par les politiques RLS du schéma. Ne placez jamais une clé `service_role` ou une clé secrète dans le code.

Le schéma a été installé dans le projet Supabase et le compte du coiffeur doit être inscrit dans `public.owners`. Pour créer un autre compte coiffeur à l’avenir, ajoutez son utilisateur dans **Authentication → Users**, puis son UUID dans `public.owners`.

Après le déploiement du formulaire sans téléphone, exécutez une fois le script `supabase/migrations/20261227_name_only_bookings.sql` dans le **SQL Editor** Supabase. Il met à jour la fonction de réservation ; les éventuels numéros déjà enregistrés sont conservés.

Pour gérer librement les prestations et leurs tarifs dans l’onglet **Coupes et tarifs** de `/admin`, exécutez une fois `supabase/migrations/20261227_manage_barber_services.sql` dans le **SQL Editor** Supabase avant de déployer cette version. Les prestations actuelles sont ajoutées au catalogue ; les anciennes réservations gardent leur nom et leur prix. Toutes les nouvelles prestations durent 30 minutes.

Pour le calendrier iCloud, exécutez également une fois `supabase/migrations/20261227_icloud_calendar_subscription.sql` dans le **SQL Editor** Supabase. Ensuite, connectez-vous à `/admin`, créez le lien privé, puis ajoutez-le une seule fois sur l’iPhone dans **Réglages → Apps → Calendrier → Comptes Calendrier → Ajouter un compte → Autre → Ajouter un calendrier avec abonnement**. Le flux contient les rendez-vous confirmés à venir ; iCloud actualise les calendriers abonnés selon son propre délai, qui n’est pas garanti instantané. Le lien donne accès aux détails des rendez-vous : gardez-le privé. Le bouton de révocation invalide l’ancien lien.

### Notifications e-mail des nouveaux rendez-vous

Chaque nouvelle réservation confirmée peut envoyer un e-mail à l’adresse de connexion de l’admin (`benjamin.n@orange.fr`). Gmail est utilisé comme expéditeur OAuth et l’adresse de l’admin apparaît comme expéditeur et destinataire.

1. Dans le Gmail de Benjamin, ouvrez **Paramètres → Voir tous les paramètres → Comptes et importation → Envoyer des e-mails en tant que → Ajouter une autre adresse e-mail**. Ajoutez `benjamin.n@orange.fr`, puis confirmez le message de vérification reçu dans cette boîte. Si Gmail demande un serveur SMTP, utilise les paramètres du fournisseur de cette adresse; ne communique jamais son mot de passe dans le chat. L’alias doit être vérifié avant l’envoi.
2. Dans [Google Cloud Console](https://console.cloud.google.com/), créez ou sélectionnez un projet et activez **Gmail API**. Configurez l’écran de consentement OAuth, ajoutez le compte Gmail expéditeur comme utilisateur de test, puis créez un identifiant OAuth de type **Application Web** avec l’URI de redirection `https://developers.google.com/oauthplayground`.
3. Ouvrez [OAuth 2.0 Playground](https://developers.google.com/oauthplayground), cliquez sur la roue dentée, cochez **Use your own OAuth credentials**, et renseignez le Client ID et le Client Secret. Autorisez le scope `https://www.googleapis.com/auth/gmail.send`, échangez le code contre des jetons et copiez le **refresh token**. Ne partagez pas ces identifiants ni ce jeton.
4. Dans **Vercel → Project → Settings → Environment Variables**, ajoutez `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN` et `APPOINTMENT_EMAIL_WEBHOOK_SECRET` (secret aléatoire long). Activez-les pour Production.
5. Dans Supabase, ouvrez **Database → Webhooks → Create a new webhook**. Choisissez `public.appointments`, l’événement **Insert**, la méthode **POST** et l’URL `https://planning-benjamin.vercel.app/api/webhooks/appointment-email`. Ajoutez l’en-tête `x-appointment-webhook-secret` avec exactement la même valeur que `APPOINTMENT_EMAIL_WEBHOOK_SECRET` dans Vercel.
6. Redéployez le site. Si l’écran OAuth Google reste en mode **Testing**, Google peut faire expirer le refresh token après 7 jours; vérifiez les exigences de publication/validation Google pour un usage durable.

Les e-mails contiennent le nom du client, l’horaire, la prestation, le prix et le lieu éventuel. Les identifiants OAuth et le secret du webhook doivent rester dans Vercel, jamais dans le code ou le navigateur. Les échecs d’envoi sont visibles dans l’historique du webhook Supabase et dans les journaux Vercel. La configuration actuelle utilise l’adresse d’admin ci-dessus; l’envoi par administrateur, si l’application devient multi-utilisateur, demandera une configuration par compte.

Pour supprimer une disponibilité qui avait déjà eu des réservations annulées, exécutez une fois `supabase/migrations/20261227_delete_availability_with_cancelled_appointments.sql` dans le **SQL Editor** Supabase. La suppression enlèvera aussi les réservations annulées associées, mais refusera de supprimer une plage ayant un rendez-vous confirmé.

Pour saisir une adresse différente à chaque séance et l’ajouter au lieu du rendez-vous, exécutez une fois `supabase/migrations/20261227_session_locations.sql` dans le **SQL Editor** Supabase. Ensuite, renseignez l’adresse lors de la création de chaque plage ; elle sera copiée dans chaque réservation et ajoutée aux fiches calendrier directes et iCloud.

Pour que le coiffeur puisse enregistrer ses lieux une fois puis les choisir pour chaque plage, exécutez d’abord `supabase/migrations/20261227_session_locations.sql` (si elle n’a pas déjà été appliquée), puis `supabase/migrations/20261227_saved_barber_locations.sql` dans le **SQL Editor** Supabase. Les adresses déjà utilisées sont importées comme lieux enregistrés. Le titre du rendez-vous dans les calendriers est « RDV Coiffeur - Benjamin » ; l’adresse choisie apparaît dans le champ Lieu.

Lorsqu’un client choisit un créneau, l’adresse de ce lieu s’affiche avant la confirmation. Les chiffres sont consultables sur `/admin/statistiques` : le diagramme et le camembert peuvent être filtrés par jour (30 jours), semaine (12 semaines) ou mois (12 mois). Les estimations sont basées sur les rendez-vous confirmés et n’attestent pas les paiements réellement encaissés.

## GitHub et Vercel

Le dépôt est connecté à Vercel. À chaque `git push` sur `main`, Vercel reconstruit et publie automatiquement le site. Il n’y a pas de variables d’environnement à recopier dans Vercel.

```powershell
git add .
git commit -m "Décrire le changement"
git push
```

## Prestations et créneaux

- Dans `/admin`, le coiffeur choisit une date sur le calendrier, puis ouvre une plage avec une heure de début et de fin réglées par pas de 15 minutes. Les jours déjà ouverts sont repérés sur le calendrier.
- Sur la page publique, les jours proposant des rendez-vous sont surlignés. Le client choisit un jour, puis une heure de départ parmi les créneaux libres, affichés toutes les 30 minutes.
- Les créneaux proposés commencent toutes les 30 minutes. Chaque prestation configurée par le coiffeur dure 30 minutes.
- Après la réservation, le client peut ouvrir un formulaire Google Agenda prérempli ou ouvrir une fiche iCalendar `.ics` individuelle. Cette fiche ne contient que le rendez-vous réservé et ne nécessite pas de souscrire au calendrier iCloud du coiffeur. iOS et les agendas mobiles demandent une confirmation avant l’ajout. La migration `supabase/migrations/20261227_single_appointment_calendar_link.sql` doit être exécutée une fois dans Supabase.
- Le calendrier iCloud du coiffeur est un abonnement en lecture seule : les rendez-vous confirmés apparaissent lors des actualisations périodiques d’Apple et les rendez-vous annulés en sont retirés après actualisation.
- Le formulaire client demande uniquement le nom et le prénom, sans numéro de téléphone.
- Une notification e-mail ou SMS au coiffeur n’est pas incluse.
