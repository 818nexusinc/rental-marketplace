/**
 * The "How it works" and FAQ content for each way people use the site. Facts here mirror the
 * rules in code (fees: payments/commission.ts; verification: trust/levels.ts; cancellations:
 * booking/cancellations.ts and migration 0064; giveaways: booking/housekeeping.ts; requests:
 * migration 0072). Change both together.
 */

export type L = { en: string; fr: string };
export type UseCase = "rent" | "buy" | "free" | "wanted" | "sell" | "give" | "money" | "trust";

export interface Guide {
  id: UseCase;
  tone: "rent" | "buy" | "give" | "want" | "ink";
  label: L;
  title: L;
  intro: L;
  steps: { title: L; body: L }[];
  goodToKnow: L[];
  cta?: { label: L; href: string };
}

export const GUIDES: Guide[] = [
  {
    id: "rent", tone: "rent",
    label: { en: "Renting", fr: "Louer" },
    title: { en: "Rent what you need, for as long as you need it", fr: "Louez ce qu'il vous faut, le temps qu'il vous faut" },
    intro: { en: "Borrow tools, camping gear, party equipment, cameras and more from people and shops near you, by the day, week or month.", fr: "Empruntez des outils, du matériel de camping, de l'équipement de fête, des appareils photo et plus encore, de gens et de boutiques près de chez vous, au jour, à la semaine ou au mois." },
    steps: [
      { title: { en: "Find it nearby", fr: "Trouvez-le près de chez vous" }, body: { en: "Search by what you need and your town, or browse a category. Filter by price, the dates you need it, and the details that matter (size, brand, power). Each listing shows the daily price, any weekly or monthly price, the deposit, and the pick-up town.", fr: "Cherchez ce qu'il vous faut et votre ville, ou parcourez une catégorie. Filtrez par prix, par dates et par les détails qui comptent (taille, marque, puissance). Chaque annonce affiche le prix par jour, le prix à la semaine ou au mois s'il y en a un, le dépôt et la ville de cueillette." } },
      { title: { en: "Pick your dates and see the full price", fr: "Choisissez vos dates et voyez le prix complet" }, body: { en: "The calendar only lets you choose days the item is free. The price updates as you go, including any longer-rental discount, seasonal price, add-ons (like an extra battery) and days the store is closed. HST is added at checkout. There's no booking fee for you.", fr: "Le calendrier ne propose que les jours où l'article est libre. Le prix se met à jour au fur et à mesure, y compris les rabais de longue durée, les prix saisonniers, les extras (comme une batterie de plus) et les jours de fermeture. La TVH est ajoutée au paiement. Aucuns frais de réservation pour vous." } },
      { title: { en: "Book and pay in the app", fr: "Réservez et payez dans l'application" }, body: { en: "Some items book instantly; others are booking requests the store answers within 24 hours, and once they accept you have 24 hours to pay. If the store has rental terms, you read and sign them at checkout. The deposit is placed as a hold on your card at pick-up, not charged.", fr: "Certains articles se réservent tout de suite; d'autres sont des demandes auxquelles la boutique répond dans les 24 heures, puis vous avez 24 heures pour payer. Si la boutique a des conditions de location, vous les lisez et les signez au paiement. Le dépôt est une retenue placée sur votre carte à la cueillette, pas un débit." } },
      { title: { en: "Pick it up and check it together", fr: "Passez le prendre et vérifiez-le ensemble" }, body: { en: "Arrange the pick-up time in the order's messages. At hand-over you and the store go through the store's checklist and can add photos of the item's condition, so everyone agrees on how it left.", fr: "Fixez l'heure de cueillette dans les messages de la commande. À la remise, vous et la boutique passez la liste de vérification et pouvez ajouter des photos de l'état de l'article, pour que tout le monde soit d'accord sur son état au départ." } },
      { title: { en: "Use it, then bring it back on time", fr: "Utilisez-le, puis rapportez-le à temps" }, body: { en: "You get reminders before the return. At return the store checks the item again. If all is well, the deposit hold is released. There's a 2-hour grace period; after that, a store's late fee may apply per day.", fr: "Vous recevez des rappels avant le retour. Au retour, la boutique vérifie de nouveau l'article. Si tout va bien, la retenue du dépôt est libérée. Il y a une période de grâce de 2 heures; ensuite, des frais de retard par jour peuvent s'appliquer." } },
      { title: { en: "Leave a review", fr: "Laissez un avis" }, body: { en: "Reviews help your neighbours choose. Stores can also rate renters, which helps good renters book faster next time.", fr: "Les avis aident vos voisins à choisir. Les boutiques peuvent aussi évaluer les locataires, ce qui aide les bons locataires à réserver plus vite la prochaine fois." } },
    ],
    goodToKnow: [
      { en: "To rent, confirm your email, phone and home address. Items worth more than $500 also need a quick ID check.", fr: "Pour louer, confirmez votre courriel, votre téléphone et votre adresse. Les articles de plus de 500 $ demandent aussi une vérification d'identité rapide." },
      { en: "Cancel before the store's cutoff (24, 48 or 72 hours before pick-up, shown on the listing) for a full refund; later, you get half back. Once picked up, it can't be cancelled.", fr: "Annulez avant l'échéance de la boutique (24, 48 ou 72 heures avant la cueillette, indiquée sur l'annonce) pour un remboursement complet; plus tard, la moitié vous est remboursée. Après la cueillette, on ne peut plus annuler." },
      { en: "Renting for an event or several units? Ask the store for a quote from the listing page.", fr: "Location pour un événement ou plusieurs unités? Demandez une soumission depuis la page de l'annonce." },
      { en: "A deposit is not insurance. An order is only called insured when an insurer has confirmed cover for that order.", fr: "Un dépôt n'est pas une assurance. Une commande n'est dite assurée que si un assureur a confirmé la couverture de cette commande." },
    ],
    cta: { label: { en: "Find something to rent", fr: "Trouver un article à louer" }, href: "/browse?mode=rent" },
  },
  {
    id: "buy", tone: "buy",
    label: { en: "Buying", fr: "Acheter" },
    title: { en: "Buy from neighbours and local shops, safely", fr: "Achetez à vos voisins et aux commerces locaux, en sécurité" },
    intro: { en: "New and pre-loved items close to home, paid in the app so your money is protected and nobody needs your phone number.", fr: "Des articles neufs ou usagés près de chez vous, payés dans l'application pour protéger votre argent, sans donner votre numéro." },
    steps: [
      { title: { en: "Find it and check the details", fr: "Trouvez-le et vérifiez les détails" }, body: { en: "Every listing shows photos (never cropped), the condition, the price, the seller's town and their returns policy. You can compare up to four listings side by side.", fr: "Chaque annonce montre des photos (jamais rognées), l'état, le prix, la ville du vendeur et sa politique de retour. Vous pouvez comparer jusqu'à quatre annonces côte à côte." } },
      { title: { en: "Add a promo code if you have one", fr: "Ajoutez un code promo si vous en avez un" }, body: { en: "Stores can offer codes and discounts for buying several of the same item. The total shown before you pay is what you pay, plus HST.", fr: "Les boutiques peuvent offrir des codes et des rabais à la quantité. Le total affiché avant de payer est ce que vous payez, plus la TVH." } },
      { title: { en: "Pay in the app", fr: "Payez dans l'application" }, body: { en: "Pay by card with Stripe. You can put items from several stores in your cart and pay once; each store gets its own order. The item is held for you while you pay.", fr: "Payez par carte avec Stripe. Vous pouvez mettre des articles de plusieurs boutiques dans votre panier et payer une seule fois; chaque boutique reçoit sa propre commande. L'article vous est réservé pendant le paiement." } },
      { title: { en: "Pick it up (or have it delivered)", fr: "Passez le prendre (ou faites-le livrer)" }, body: { en: "Arrange pick-up in the order's messages. Some stores deliver locally; you'll see that on the listing. The seller marks it handed over when you have it.", fr: "Fixez la cueillette dans les messages de la commande. Certaines boutiques livrent localement; c'est indiqué sur l'annonce. Le vendeur indique la remise quand vous l'avez." } },
      { title: { en: "Return it if the store allows", fr: "Retournez-le si la boutique le permet" }, body: { en: "Each store sets its own returns window: none, 7, 14 or 30 days after pick-up. Ask for a return from your order with a reason; once the store has the item back, it refunds you in the app.", fr: "Chaque boutique fixe sa période de retour : aucune, 7, 14 ou 30 jours après la cueillette. Demandez un retour depuis votre commande avec une raison; quand la boutique a récupéré l'article, elle vous rembourse dans l'application." } },
    ],
    goodToKnow: [
      { en: "Purchases over $2,000 need a quick ID check.", fr: "Les achats de plus de 2 000 $ demandent une vérification d'identité rapide." },
      { en: "If a seller asks you to pay by e-transfer, cash or a payment app, don't: that money isn't protected and we can't help get it back.", fr: "Si un vendeur vous demande de payer par virement, en argent comptant ou par une application de paiement, refusez : cet argent n'est pas protégé et nous ne pourrons pas aider à le récupérer." },
      { en: "You can cancel a purchase for a full refund until you've picked it up.", fr: "Vous pouvez annuler un achat avec remboursement complet tant que vous ne l'avez pas récupéré." },
    ],
    cta: { label: { en: "Shop items for sale", fr: "Voir les articles à vendre" }, href: "/browse?mode=buy" },
  },
  {
    id: "free", tone: "give",
    label: { en: "Getting things free", fr: "Obtenir gratuitement" },
    title: { en: "Pick up free things your neighbours are giving away", fr: "Récupérez gratuitement ce que vos voisins donnent" },
    intro: { en: "Furniture, kids' things, garden supplies and more, free to a good home. No payment, no haggling.", fr: "Meubles, articles pour enfants, jardinage et plus, gratuits pour une bonne maison. Aucun paiement, aucun marchandage." },
    steps: [
      { title: { en: "Browse free items", fr: "Parcourez les articles gratuits" }, body: { en: "Choose \"Free\" when you browse, or look at the Give away section on the home page.", fr: "Choisissez « Gratuit » quand vous parcourez, ou consultez la section Donner sur la page d'accueil." } },
      { title: { en: "Claim it", fr: "Réservez-le" }, body: { en: "Tap \"Claim it\". It's kept for you straight away; you don't pay anything. You need a confirmed email, and you can hold up to 3 free items at a time.", fr: "Touchez « Le réserver ». Il vous est gardé tout de suite; vous ne payez rien. Il faut un courriel confirmé, et vous pouvez réserver jusqu'à 3 articles gratuits à la fois." } },
      { title: { en: "Arrange the pick-up", fr: "Organisez la cueillette" }, body: { en: "Agree on a time in the order's messages. Please pick up within 14 days; after that the item goes back up for someone else.", fr: "Entendez-vous sur une heure dans les messages. Récupérez l'article dans les 14 jours; ensuite, il est remis à la disposition de quelqu'un d'autre." } },
      { title: { en: "Say thanks", fr: "Dites merci" }, body: { en: "A quick review means a lot to people who give things away.", fr: "Un petit avis fait plaisir aux gens qui donnent." } },
    ],
    goodToKnow: [
      { en: "If you can't make it, tap \"I can't make it: release it\" on your order so someone else can have it.", fr: "Si vous ne pouvez pas y aller, libérez la réservation depuis votre commande pour que quelqu'un d'autre en profite." },
    ],
    cta: { label: { en: "See free items", fr: "Voir les articles gratuits" }, href: "/browse?mode=free" },
  },
  {
    id: "wanted", tone: "want",
    label: { en: "Asking for an item", fr: "Demander un article" },
    title: { en: "Can't find it? Ask, and let neighbours come to you", fr: "Introuvable? Demandez-le, et vos voisins viendront à vous" },
    intro: { en: "Post a \"looking for\" request. People who have the item answer with a listing to rent, sell or give it to you.", fr: "Publiez une demande « recherché ». Les gens qui ont l'article répondent avec une annonce pour vous le louer, le vendre ou le donner." },
    steps: [
      { title: { en: "Say what you need", fr: "Dites ce qu'il vous faut" }, body: { en: "Give it a clear name, add details if they help, and pick a category if you know it.", fr: "Donnez-lui un nom clair, ajoutez des détails utiles et choisissez une catégorie si vous la connaissez." } },
      { title: { en: "Choose how you'd get it", fr: "Choisissez comment l'obtenir" }, body: { en: "Rent, buy, get it free, or any mix. Add a budget and the dates you need it, if you like.", fr: "Louer, acheter, l'obtenir gratuitement, ou un mélange. Ajoutez un budget et des dates si vous le souhaitez." } },
      { title: { en: "Post it", fr: "Publiez-la" }, body: { en: "Your request shows your first name and last initial, your town and the first three characters of your postal code. Never your full name, street or contact details.", fr: "Votre demande affiche votre prénom et l'initiale de votre nom, votre ville et les trois premiers caractères de votre code postal. Jamais votre nom complet, votre rue ni vos coordonnées." } },
      { title: { en: "Get answers by email", fr: "Recevez les réponses par courriel" }, body: { en: "When someone offers a listing, we email you. Open the request to see each answer as a listing card.", fr: "Quand quelqu'un propose une annonce, nous vous écrivons. Ouvrez la demande pour voir chaque réponse sous forme d'annonce." } },
      { title: { en: "Book or buy it like any listing", fr: "Réservez-la ou achetez-la comme toute annonce" }, body: { en: "Pick the answer you like and rent, buy or claim it in the app. Then mark your request found.", fr: "Choisissez la réponse qui vous convient et louez, achetez ou réservez dans l'application. Indiquez ensuite que vous l'avez trouvé." } },
    ],
    goodToKnow: [
      { en: "You can have 5 open requests at a time. Each stays open for 30 days and you can reopen it.", fr: "Vous pouvez avoir 5 demandes ouvertes à la fois. Chacune reste ouverte 30 jours et peut être rouverte." },
      { en: "Not what you need? Tap \"Not what I need\" on an answer and it won't be offered again.", fr: "Ce n'est pas ce qu'il vous faut? Touchez « Pas ce qu'il me faut » et cette réponse ne sera plus proposée." },
    ],
    cta: { label: { en: "Ask for an item", fr: "Demander un article" }, href: "/requests/new" },
  },
  {
    id: "sell", tone: "ink",
    label: { en: "Renting out and selling", fr: "Louer et vendre vos articles" },
    title: { en: "Earn from things you own, in about a minute", fr: "Gagnez de l'argent avec vos affaires, en une minute environ" },
    intro: { en: "Individuals and local businesses list here. Snap a few photos, set a price, and your store is created for you.", fr: "Particuliers et entreprises locales publient ici. Prenez quelques photos, fixez un prix, et votre boutique est créée pour vous." },
    steps: [
      { title: { en: "Snap and post", fr: "Photographiez et publiez" }, body: { en: "Tap \"List an item\", add photos, and choose rent, sell or give away. The assistant can suggest a title, description, category and price from your photos; you edit and decide. Your first listing creates your store automatically from your town and postal code.", fr: "Touchez « Publier un article », ajoutez des photos et choisissez louer, vendre ou donner. L'assistant peut suggérer un titre, une description, une catégorie et un prix à partir de vos photos; vous modifiez et décidez. Votre première annonce crée votre boutique automatiquement à partir de votre ville et de votre code postal." } },
      { title: { en: "Set your rules", fr: "Fixez vos règles" }, body: { en: "Daily, weekly and monthly prices, deposits, longer-rental and bulk discounts, seasonal prices, closed days, a cleaning gap between rentals, late fees, your cancellation cutoff and your returns window. Add-ons, rental terms and pick-up/return checklists are there when you want them.", fr: "Prix au jour, à la semaine et au mois, dépôts, rabais de longue durée et à la quantité, prix saisonniers, jours de fermeture, délai de nettoyage entre locations, frais de retard, échéance d'annulation et période de retour. Les extras, conditions de location et listes de vérification sont là quand vous les voulez." } },
      { title: { en: "Connect payouts", fr: "Activez les versements" }, body: { en: "To get paid, connect a bank account through Stripe (a few minutes). Giveaways don't need it.", fr: "Pour être payé, liez un compte bancaire avec Stripe (quelques minutes). Les dons n'en ont pas besoin." } },
      { title: { en: "Share it", fr: "Partagez-la" }, body: { en: "Every listing has a short link, a QR code and a share image ready for Facebook, Instagram, WhatsApp and more.", fr: "Chaque annonce a un lien court, un code QR et une image prête pour Facebook, Instagram, WhatsApp et plus." } },
      { title: { en: "Hand over, get it back, get paid", fr: "Remettez, récupérez, soyez payé" }, body: { en: "Do the check-out and check-in in the app with photos. After the order is complete, your share is paid to your bank: the listed price minus 10% commission.", fr: "Faites la remise et le retour dans l'application avec photos. Une fois la commande terminée, votre part est versée à votre banque : le prix affiché moins 10 % de commission." } },
    ],
    goodToKnow: [
      { en: "You keep 90% of every order. There's no monthly fee.", fr: "Vous gardez 90 % de chaque commande. Aucuns frais mensuels." },
      { en: "Your phone number and email are never shown; customers message you in the app.", fr: "Votre numéro et votre courriel ne sont jamais affichés; les clients vous écrivent dans l'application." },
      { en: "Damage or a late return? The deposit is held and a staff member reviews it with you; we never take money from a deposit automatically.", fr: "Dommage ou retard? Le dépôt est retenu et un membre de l'équipe l'examine avec vous; nous ne prélevons jamais un dépôt automatiquement." },
      { en: "Already on Facebook Marketplace? Bring every listing over in one click (descriptions, prices and photos), or screenshot them from your phone.", fr: "Déjà sur Facebook Marketplace? Apportez toutes vos annonces en un clic (descriptions, prix et photos), ou faites-en une capture depuis votre téléphone." },
    ],
    cta: { label: { en: "List an item", fr: "Publier un article" }, href: "/post" },
  },
  {
    id: "give", tone: "give",
    label: { en: "Giving things away", fr: "Donner vos articles" },
    title: { en: "Give things a second life", fr: "Donnez une seconde vie à vos affaires" },
    intro: { en: "Clear space and help a neighbour. Posting a giveaway is free and takes a minute.", fr: "Libérez de l'espace et aidez un voisin. Publier un don est gratuit et prend une minute." },
    steps: [
      { title: { en: "Post it as a giveaway", fr: "Publiez-le comme don" }, body: { en: "Choose \"Give away\" when you post. Photos and a short note are enough. No payouts setup needed.", fr: "Choisissez « Donner » quand vous publiez. Des photos et une courte note suffisent. Aucun versement à configurer." } },
      { title: { en: "Someone claims it", fr: "Quelqu'un le réserve" }, body: { en: "The first person to claim it gets it. You'll see the claim in your store's orders.", fr: "La première personne qui le réserve l'obtient. Vous voyez la réservation dans les commandes de votre boutique." } },
      { title: { en: "Agree a pick-up", fr: "Convenez d'une cueillette" }, body: { en: "Message in the app to pick a time. If they don't come within 14 days, the item goes back up automatically.", fr: "Écrivez dans l'application pour choisir une heure. S'ils ne viennent pas dans les 14 jours, l'article est remis en ligne automatiquement." } },
      { title: { en: "Mark it handed over", fr: "Indiquez la remise" }, body: { en: "That closes the order. You can release a claim at any time if plans change.", fr: "Cela ferme la commande. Vous pouvez libérer une réservation à tout moment si les plans changent." } },
    ],
    goodToKnow: [
      { en: "Check Wanted requests: someone nearby may be looking for exactly what you're giving away.", fr: "Consultez les demandes : quelqu'un près de chez vous cherche peut-être exactement ce que vous donnez." },
    ],
    cta: { label: { en: "Give something away", fr: "Donner un article" }, href: "/post?mode=give" },
  },
];

export interface FaqGroup { id: UseCase; title: L; items: { q: L; a: L }[] }

export const FAQ_GROUPS: FaqGroup[] = [
  {
    id: "rent", title: { en: "Renting", fr: "Location" },
    items: [
      { q: { en: "What do I need to rent something?", fr: "Que me faut-il pour louer?" }, a: { en: "An account with a confirmed email, phone number and home address. For items worth more than $500, or in some higher-risk categories, we also ask for a quick ID check. It's done once and helps stores trust you.", fr: "Un compte avec un courriel, un téléphone et une adresse confirmés. Pour les articles de plus de 500 $, ou dans certaines catégories à risque, nous demandons aussi une vérification d'identité rapide. Elle se fait une fois et aide les boutiques à vous faire confiance." } },
      { q: { en: "How is the rental price worked out?", fr: "Comment le prix de location est-il calculé?" }, a: { en: "From the store's daily, weekly or monthly price, whichever is cheapest for your dates, then any longer-rental discount, seasonal price and add-ons. Some stores don't charge for days they're closed. You see the full breakdown before you pay; HST is added at checkout.", fr: "À partir du prix au jour, à la semaine ou au mois de la boutique, le moins cher pour vos dates, puis les rabais de longue durée, les prix saisonniers et les extras. Certaines boutiques ne facturent pas leurs jours de fermeture. Vous voyez le détail avant de payer; la TVH est ajoutée au paiement." } },
      { q: { en: "What's the difference between instant booking and a booking request?", fr: "Quelle différence entre réservation instantanée et demande de réservation?" }, a: { en: "Instant booking confirms straight away. A booking request goes to the store, which has 24 hours to accept. Your dates are held meanwhile; once they accept, you have 24 hours to pay to confirm. Nothing is charged before that.", fr: "La réservation instantanée est confirmée tout de suite. Une demande va à la boutique, qui a 24 heures pour l'accepter. Vos dates sont gardées entre-temps; une fois acceptée, vous avez 24 heures pour payer. Rien n'est débité avant." } },
      { q: { en: "How does the deposit work?", fr: "Comment fonctionne le dépôt?" }, a: { en: "It's a hold placed on your card at pick-up, not a charge. It's released after the item comes back in good condition. For long rentals the hold is renewed automatically. If there's damage or a late return, the store opens a case and a staff member reviews it; nothing is taken automatically.", fr: "C'est une retenue placée sur votre carte à la cueillette, pas un débit. Elle est libérée quand l'article revient en bon état. Pour les longues locations, la retenue est renouvelée automatiquement. En cas de dommage ou de retard, la boutique ouvre un dossier et un membre de l'équipe l'examine; rien n'est prélevé automatiquement." } },
      { q: { en: "Can I cancel?", fr: "Puis-je annuler?" }, a: { en: "Yes, from your order. Before the store's cutoff (24, 48 or 72 hours before pick-up, shown on the listing) you get a full refund. After that, you get half back. Once you've picked it up, the rental can't be cancelled. If the store cancels, you always get everything back.", fr: "Oui, depuis votre commande. Avant l'échéance de la boutique (24, 48 ou 72 heures avant la cueillette, indiquée sur l'annonce), le remboursement est complet. Ensuite, vous récupérez la moitié. Après la cueillette, on ne peut plus annuler. Si la boutique annule, vous êtes toujours remboursé en entier." } },
      { q: { en: "What if I'm late bringing it back?", fr: "Et si je rapporte l'article en retard?" }, a: { en: "There's a 2-hour grace period. After that, the store's late fee per day may apply (it's shown on the listing), and the next renter may be waiting. Message the store as soon as you know you'll be late.", fr: "Il y a une période de grâce de 2 heures. Ensuite, les frais de retard par jour de la boutique peuvent s'appliquer (ils sont indiqués sur l'annonce), et le prochain locataire attend peut-être. Écrivez à la boutique dès que vous savez que vous serez en retard." } },
      { q: { en: "Is the item insured?", fr: "L'article est-il assuré?" }, a: { en: "Not automatically. A deposit isn't insurance, and a store's own insurance doesn't automatically cover your order. We only call an order insured when an insurer has confirmed cover for that specific order.", fr: "Pas automatiquement. Un dépôt n'est pas une assurance, et l'assurance d'une boutique ne couvre pas automatiquement votre commande. Une commande n'est dite assurée que si un assureur a confirmé la couverture de cette commande précise." } },
      { q: { en: "Can I get a quote for an event or several items?", fr: "Puis-je obtenir une soumission pour un événement ou plusieurs articles?" }, a: { en: "Yes. Use \"Ask for a quote\" on the listing with your dates and quantity. The store answers with a total and deposit, valid for 7 days, and you pay through the normal checkout.", fr: "Oui. Utilisez « Demander une soumission » sur l'annonce avec vos dates et la quantité. La boutique répond avec un total et un dépôt, valides 7 jours, et vous payez par le paiement habituel." } },
    ],
  },
  {
    id: "buy", title: { en: "Buying", fr: "Achat" },
    items: [
      { q: { en: "How do I pay?", fr: "Comment payer?" }, a: { en: "By card, in the app, through Stripe. You pay the listed price plus HST; there's no buyer fee. Never pay a seller by e-transfer, cash or a payment app: those payments aren't protected.", fr: "Par carte, dans l'application, avec Stripe. Vous payez le prix affiché plus la TVH; aucuns frais pour l'acheteur. Ne payez jamais un vendeur par virement, en argent comptant ou par une application de paiement : ces paiements ne sont pas protégés." } },
      { q: { en: "Can I buy from several stores at once?", fr: "Puis-je acheter dans plusieurs boutiques à la fois?" }, a: { en: "Yes. Add items to your cart and pay once. Each store gets its own order with its own pick-up and rules.", fr: "Oui. Ajoutez les articles au panier et payez une fois. Chaque boutique reçoit sa propre commande avec sa cueillette et ses règles." } },
      { q: { en: "Can I return something I bought?", fr: "Puis-je retourner un achat?" }, a: { en: "If the store offers returns. Each store chooses none, 7, 14 or 30 days after pick-up; it's shown on the listing before you buy. Request the return from your order with a reason. If the store declines, a staff member can take a look.", fr: "Si la boutique accepte les retours. Chaque boutique choisit aucun, 7, 14 ou 30 jours après la cueillette; c'est indiqué avant l'achat. Demandez le retour depuis votre commande avec une raison. Si la boutique refuse, un membre de l'équipe peut examiner la situation." } },
      { q: { en: "How do promo codes work?", fr: "Comment fonctionnent les codes promo?" }, a: { en: "Stores create their own codes. Enter one on the listing or in your cart; it applies to items from the store that issued it, within the code's dates and limits.", fr: "Les boutiques créent leurs propres codes. Entrez-en un sur l'annonce ou dans le panier; il s'applique aux articles de la boutique qui l'a émis, selon ses dates et limites." } },
      { q: { en: "Do you deliver?", fr: "Livrez-vous?" }, a: { en: "Some stores deliver locally for a fee; the listing says if they do and to which towns. Otherwise it's pick-up from the store.", fr: "Certaines boutiques livrent localement moyennant des frais; l'annonce l'indique, avec les villes desservies. Sinon, c'est la cueillette à la boutique." } },
    ],
  },
  {
    id: "free", title: { en: "Free items and giving away", fr: "Articles gratuits et dons" },
    items: [
      { q: { en: "Are free items really free?", fr: "Les articles gratuits le sont-ils vraiment?" }, a: { en: "Yes. Claiming costs nothing and no card is needed. Please don't offer or ask for money for a giveaway.", fr: "Oui. Réserver ne coûte rien et aucune carte n'est demandée. N'offrez pas et ne demandez pas d'argent pour un don." } },
      { q: { en: "How many free items can I claim?", fr: "Combien d'articles gratuits puis-je réserver?" }, a: { en: "Up to 3 at a time. Each claim is kept for 14 days; if it isn't picked up by then, the item goes back up for someone else.", fr: "Jusqu'à 3 à la fois. Chaque réservation est gardée 14 jours; si l'article n'est pas récupéré d'ici là, il est remis en ligne pour quelqu'un d'autre." } },
      { q: { en: "I'm giving something away. Do I need payouts?", fr: "Je donne un article. Dois-je configurer les versements?" }, a: { en: "No. Giveaways work without a bank account. You only need payouts if you also rent out or sell.", fr: "Non. Les dons fonctionnent sans compte bancaire. Les versements ne sont nécessaires que si vous louez ou vendez aussi." } },
    ],
  },
  {
    id: "wanted", title: { en: "Wanted requests", fr: "Demandes" },
    items: [
      { q: { en: "What is a Wanted request?", fr: "Qu'est-ce qu'une demande?" }, a: { en: "A public note saying what you're looking for and whether you'd rent, buy or take it free. People who have it answer with a listing, and you get an email.", fr: "Une note publique qui dit ce que vous cherchez et si vous le loueriez, l'achèteriez ou le prendriez gratuitement. Les gens qui l'ont répondent avec une annonce, et vous recevez un courriel." } },
      { q: { en: "What do other people see?", fr: "Que voient les autres?" }, a: { en: "Your first name and last initial, your town and the first three characters of your postal code, plus what you wrote. Phone numbers, emails and links are blocked.", fr: "Votre prénom et l'initiale de votre nom, votre ville et les trois premiers caractères de votre code postal, plus ce que vous avez écrit. Les numéros, courriels et liens sont bloqués." } },
      { q: { en: "I have what someone asked for. How do I answer?", fr: "J'ai ce que quelqu'un demande. Comment répondre?" }, a: { en: "Open the request and tap \"List it now\": the posting screen opens with the item filled in, and your listing is sent to them when it goes live. If you already have a matching listing, send it with a short note.", fr: "Ouvrez la demande et touchez « L'afficher maintenant » : l'écran de publication s'ouvre avec l'article déjà rempli, et votre annonce lui est envoyée dès sa mise en ligne. Si vous avez déjà une annonce qui convient, envoyez-la avec une courte note." } },
      { q: { en: "How long does a request stay up?", fr: "Combien de temps une demande reste-t-elle en ligne?" }, a: { en: "30 days. You can reopen it, mark it found or close it at any time. You can have 5 open at once.", fr: "30 jours. Vous pouvez la rouvrir, indiquer que vous l'avez trouvé ou la fermer à tout moment. Vous pouvez en avoir 5 ouvertes à la fois." } },
    ],
  },
  {
    id: "sell", title: { en: "Renting out and selling", fr: "Louer et vendre" },
    items: [
      { q: { en: "What does it cost to list?", fr: "Combien coûte une annonce?" }, a: { en: "Listing is free and there's no monthly fee. When an order completes we keep 10% commission and pay you the rest. Giveaways are free.", fr: "Publier est gratuit et il n'y a aucuns frais mensuels. Quand une commande est terminée, nous gardons 10 % de commission et vous versons le reste. Les dons sont gratuits." } },
      { q: { en: "When do I get paid?", fr: "Quand suis-je payé?" }, a: { en: "After the order is complete (the rental is returned or the purchase is picked up), your share goes to the bank account you connected through Stripe. Your payout statement shows every order.", fr: "Une fois la commande terminée (location rapportée ou achat récupéré), votre part est versée au compte bancaire lié avec Stripe. Votre relevé de versements montre chaque commande." } },
      { q: { en: "Do I need a business to open a store?", fr: "Faut-il une entreprise pour ouvrir une boutique?" }, a: { en: "No. Your first listing creates a personal store automatically. Businesses can set up a full store with a logo, team members and their own policies.", fr: "Non. Votre première annonce crée automatiquement une boutique personnelle. Les entreprises peuvent créer une boutique complète avec un logo, une équipe et leurs propres politiques." } },
      { q: { en: "How do I protect my items?", fr: "Comment protéger mes articles?" }, a: { en: "Set a deposit, use pick-up and return checklists with photos, add your own rental terms, and choose whether renters need to request first. Late returns and damage go to a staff case where we review the evidence with you.", fr: "Fixez un dépôt, utilisez les listes de vérification avec photos, ajoutez vos conditions de location et choisissez si les locataires doivent d'abord faire une demande. Les retards et dommages passent par un dossier où nous examinons les preuves avec vous." } },
      { q: { en: "Can I bring my Facebook Marketplace listings?", fr: "Puis-je apporter mes annonces Facebook Marketplace?" }, a: { en: "Yes, in one click. On a computer, add the Pluvo button to your bookmarks once, open Your listings on Facebook and click it: every listing comes over with its description, price, condition and photos, as drafts you check before they go live. On a phone, add screenshots of your listings instead. We never ask for your Facebook password.", fr: "Oui, en un clic. Sur un ordinateur, ajoutez une fois le bouton Pluvo à vos favoris, ouvrez Vos annonces sur Facebook et cliquez dessus : chaque annonce arrive avec sa description, son prix, son état et ses photos, en brouillons à vérifier avant la mise en ligne. Sur un téléphone, ajoutez plutôt des captures de vos annonces. Nous ne demandons jamais votre mot de passe Facebook." } },
      { q: { en: "Why can't I add my phone number or website?", fr: "Pourquoi ne puis-je pas ajouter mon numéro ou mon site?" }, a: { en: "All contact and payment stays in the app. That keeps your details private, keeps deposits and refunds working, and lets us help if something goes wrong.", fr: "Tous les échanges et paiements restent dans l'application. Cela protège vos coordonnées, garde les dépôts et remboursements fonctionnels et nous permet d'aider en cas de problème." } },
    ],
  },
  {
    id: "trust", title: { en: "Safety, privacy and your account", fr: "Sécurité, vie privée et compte" },
    items: [
      { q: { en: "How do you check members?", fr: "Comment vérifiez-vous les membres?" }, a: { en: "Everyone confirms their email. Renters also confirm a phone and home address, and higher-value rentals and purchases need an ID check. Stores that upload a licence or permit get a verified badge once staff check it.", fr: "Tout le monde confirme son courriel. Les locataires confirment aussi un téléphone et une adresse, et les locations et achats de valeur demandent une vérification d'identité. Les boutiques qui téléversent une licence ou un permis obtiennent un badge vérifié après contrôle par l'équipe." } },
      { q: { en: "Who can see my address and phone number?", fr: "Qui voit mon adresse et mon numéro?" }, a: { en: "Nobody publicly. Stores see your name for an order; maps show only approximate areas. Messages stay in the app and contact details are blocked in them.", fr: "Personne publiquement. Les boutiques voient votre nom pour une commande; les cartes ne montrent que des zones approximatives. Les messages restent dans l'application et les coordonnées y sont bloquées." } },
      { q: { en: "Where is the service available?", fr: "Où le service est-il offert?" }, a: { en: "In New Brunswick for now, in English and French.", fr: "Au Nouveau-Brunswick pour l'instant, en français et en anglais." } },
      { q: { en: "Can I download or delete my data?", fr: "Puis-je télécharger ou supprimer mes données?" }, a: { en: "Yes, from Account › Data and privacy. You can download your data or ask to close your account once nothing is open.", fr: "Oui, depuis Compte › Données et vie privée. Vous pouvez télécharger vos données ou demander la fermeture du compte quand rien n'est en cours." } },
      { q: { en: "Something went wrong with an order. What now?", fr: "Un problème avec une commande. Que faire?" }, a: { en: "Message the other side in the order first. If you can't sort it out, use \"Report this conversation\" in the order's messages and our team will step in.", fr: "Écrivez d'abord à l'autre partie dans la commande. Si vous n'arrivez pas à régler la situation, utilisez « Signaler cette conversation » dans les messages de la commande et notre équipe interviendra." } },
    ],
  },
];
