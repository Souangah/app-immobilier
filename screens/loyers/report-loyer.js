import React, { useContext, useEffect, useState, useCallback, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  StatusBar,
  TextInput,
  Pressable,
  Alert,
  Platform,
  KeyboardAvoidingView,
  BackHandler,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import DateTimePicker from "@react-native-community/datetimepicker";
import { GlobalContext } from "../../config/globaluser";

/* ------------------------------------------------------------------ */
/*  Constantes                                                         */
/* ------------------------------------------------------------------ */

const BLEU = "#275edd";
const BLEU_FONCE = "#1b43a8";
const BLEU_CLAIR = "#EEF4FF";
const ROUGE = "#DC2626";
const ROUGE_CLAIR = "#FEF2F2";
const AMBRE = "#D97706";
const AMBRE_CLAIR = "#FFFBEB";
const VERT = "#16A34A";
const VERT_CLAIR = "#F0FDF4";
const ENCRE = "#0F172A";
const GRIS = "#64748B";
const GRIS_CLAIR = "#94A3B8";
const FOND = "#F4F7FB";

const API = "https://sidneyespace.net/paiement/loyers-a-reporter.php";
const MOTIF_MIN = 10;

const MOIS_FR = [
  "janvier", "fevrier", "mars", "avril", "mai", "juin",
  "juillet", "aout", "septembre", "octobre", "novembre", "decembre",
];

/* ------------------------------------------------------------------ */
/*  Outils                                                             */
/* ------------------------------------------------------------------ */

const normalize = (s) =>
  String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(".", "")
    .trim();

// Formatage sans dépendre de toLocaleString (inégal sur Android)
const formatMontant = (v) => {
  const n = parseInt(String(v || "0").replace(/[^\d-]/g, ""), 10) || 0;
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
};

const toNumber = (v) => parseInt(String(v || "0").replace(/[^\d-]/g, ""), 10) || 0;

// 2026-11-30 -> 30/11/2026
const formatDate = (s) => {
  const m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(s || "");
};

// Date locale -> YYYY-MM-DD (évite le décalage de toISOString)
const dateVersSql = (d) => {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

const dansJours = (n) => new Date(Date.now() + n * 24 * 3600000);

const capitaliser = (s) => {
  const t = String(s || "");
  return t.charAt(0).toUpperCase() + t.slice(1);
};

// Index unique par mois (annee * 12 + mois), ou null si illisible
const getPeriodIndex = (l) => {
  const codeMois = parseInt(l.code_mois, 10);
  const annee = parseInt(l.annee, 10);
  if (!isNaN(codeMois) && codeMois >= 1 && codeMois <= 12 && !isNaN(annee)) {
    return annee * 12 + (codeMois - 1);
  }

  const m = normalize(l.mois);
  let moisNum = -1;
  if (/^\d{1,2}$/.test(m)) {
    moisNum = parseInt(m, 10) - 1;
  } else if (m.length >= 3) {
    moisNum = MOIS_FR.findIndex((x) => x === m || x.startsWith(m));
  }
  if (!isNaN(annee) && moisNum >= 0 && moisNum <= 11) {
    return annee * 12 + moisNum;
  }

  const s = String(l.date_echeance || "");
  let match = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) return parseInt(match[1], 10) * 12 + (parseInt(match[2], 10) - 1);
  match = s.match(/^(\d{2})[\/-](\d{2})[\/-](\d{4})/);
  if (match) return parseInt(match[3], 10) * 12 + (parseInt(match[2], 10) - 1);
  return null;
};

// Sécurité côté app (l'API filtre déjà) :
// - "En retard" : tous les mois
// - "En attente" : uniquement le mois en cours
const isReportable = (l, moisServeur, anneeServeur) => {
  const etat = normalize(l.etat);
  if (etat.includes("retard")) return true;

  if (etat.includes("en attente") || etat === "attente") {
    const idx = getPeriodIndex(l);
    if (idx === null) return false;
    const now = new Date();
    const mois = moisServeur ? parseInt(moisServeur, 10) : now.getMonth() + 1;
    const annee = anneeServeur ? parseInt(anneeServeur, 10) : now.getFullYear();
    return idx === annee * 12 + (mois - 1);
  }
  return false;
};

const estRetard = (l) => normalize(l.etat).includes("retard");

// Clé unique d'un loyer : numero + contrat
const cleLoyer = (l) =>
  `${String(l?.numero || "")}|${String(l?.contrat || l?.numero_contrat || "")}`;

const trierParContrat = (a, b) => {
  const ca = String(a.contrat || "");
  const cb = String(b.contrat || "");
  if (ca !== cb) return ca.localeCompare(cb);
  return String(a.date_echeance || "").localeCompare(String(b.date_echeance || ""));
};

const reportValide = (r) => ["Reporter", "Reporté", "Approuvé"].includes(r.etat_report);

const styleEtatReport = (etat) => {
  if (etat === "En attente") return { bg: AMBRE_CLAIR, fg: AMBRE, icon: "time-outline" };
  if (["Reporter", "Reporté", "Approuvé"].includes(etat)) return { bg: VERT_CLAIR, fg: VERT, icon: "checkmark-circle" };
  return { bg: ROUGE_CLAIR, fg: ROUGE, icon: "close-circle" };
};

/* ------------------------------------------------------------------ */
/*  Petits composants                                                  */
/* ------------------------------------------------------------------ */

function ChipLogement({ texte }) {
  if (!texte) return null;
  return (
    <View style={styles.chip}>
      <Ionicons name="home" size={12} color={BLEU} />
      <Text style={styles.chipText} numberOfLines={1}>{texte}</Text>
    </View>
  );
}

function EnteteGroupe({ titre, nombre }) {
  if (!titre) return null;
  return (
    <View style={styles.groupeHeader}>
      <View style={styles.groupeIcone}>
        <Ionicons name="home" size={13} color="white" />
      </View>
      <Text style={styles.groupeTitle} numberOfLines={1}>{titre}</Text>
      <View style={styles.groupeCount}>
        <Text style={styles.groupeCountText}>{nombre}</Text>
      </View>
    </View>
  );
}

function Vide({ icone, couleur, titre, sous }) {
  return (
    <View style={styles.empty}>
      <View style={[styles.emptyIcone, { backgroundColor: couleur + "18" }]}>
        <Ionicons name={icone} size={40} color={couleur} />
      </View>
      <Text style={styles.emptyText}>{titre}</Text>
      {sous ? <Text style={styles.emptySub}>{sous}</Text> : null}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/*  Écran                                                              */
/* ------------------------------------------------------------------ */

export default function ReportLoyer({ navigation }) {
  const { user } = useContext(GlobalContext);

  const [loyers, setLoyers] = useState([]);
  const [loyersReportes, setLoyersReportes] = useState([]);
  const [reports, setReports] = useState([]);
  const [logements, setLogements] = useState([]);
  const [moisServeur, setMoisServeur] = useState(null);
  const [anneeServeur, setAnneeServeur] = useState(null);

  const [loading, setLoading] = useState(true);
  const [fetching, setFetching] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [erreur, setErreur] = useState(null);

  const [activeTab, setActiveTab] = useState("attente"); // attente | demandes | reporte
  const [contratFiltre, setContratFiltre] = useState("TOUS");

  const [showModal, setShowModal] = useState(false);
  const [selected, setSelected] = useState(null);
  const [motif, setMotif] = useState("");
  const [dateReport, setDateReport] = useState(dansJours(15));
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [sending, setSending] = useState(false);

  /* ----------------------------- Chargement ----------------------------- */

  const fetchData = useCallback(async () => {
    if (!user?.matricule) {
      setLoading(false);
      setRefreshing(false);
      return;
    }
    setFetching(true);
    try {
      const contratParam =
        contratFiltre === "TOUS" ? "" : `&contrat=${encodeURIComponent(contratFiltre)}`;
      const res = await fetch(
        `${API}?matricule=${encodeURIComponent(user.matricule)}${contratParam}`
      );
      const text = await res.text();
      if (text.trim().startsWith("<")) throw new Error("Réponse invalide du serveur");
      const json = JSON.parse(text);

      if (json.success) {
        setErreur(null);
        setLoyers(json.loyers || []);
        setLoyersReportes(json.loyers_reportes || []);
        setReports(json.reports || []);
        if (json.mois_serveur) setMoisServeur(json.mois_serveur);
        if (json.annee_serveur) setAnneeServeur(json.annee_serveur);
        // On ne remplace la liste des logements que si elle est fournie
        if (json.logements) setLogements(json.logements);
      } else {
        setErreur(json.message || "Impossible de charger les loyers");
      }
    } catch (e) {
      console.log(e);
      setErreur("Connexion impossible. Vérifiez votre réseau et réessayez.");
    } finally {
      setLoading(false);
      setFetching(false);
      setRefreshing(false);
    }
  }, [user?.matricule, contratFiltre]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchData();
  }, [fetchData]);

  // Le bouton retour Android ferme d'abord la fenêtre de report
  useEffect(() => {
    if (!showModal) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      setShowModal(false);
      return true;
    });
    return () => sub.remove();
  }, [showModal]);

  /* ------------------------------ Logements ------------------------------ */

  const libelleLogement = useCallback((l) => {
    const numero = String(l.numero || l.numero_contrat || "");
    const local = l.intitule_local || l.local || l.local_code || "";
    const lieu = [l.quartier, l.ville].filter(Boolean).join(" - ");
    return { numero, local, lieu, titre: `${local}${lieu ? " - " + lieu : ""}` };
  }, []);

  // Contrat d'abord, puis local en secours
  const logementDe = useCallback(
    (item) => {
      if (!logements || logements.length === 0) return null;
      const numContrat = String(item.contrat || item.numero_contrat || "");
      if (numContrat !== "") {
        const parContrat = logements.find(
          (l) => String(l.numero || l.numero_contrat || "") === numContrat
        );
        if (parContrat) return parContrat;
      }
      const codeLocal = String(item.code_local || item.local || item.local_code || "");
      if (codeLocal !== "") {
        return (
          logements.find((l) => String(l.local_code || l.local || "") === codeLocal) || null
        );
      }
      return null;
    },
    [logements]
  );

  const texteChip = useCallback(
    (item) => {
      const log = logementDe(item);
      if (log) return `${libelleLogement(log).titre} • Contrat ${log.numero}`;
      if (item.contrat) return `Contrat ${item.contrat}${item.intitule_local ? " • " + item.intitule_local : ""}`;
      return "";
    },
    [logementDe, libelleLogement]
  );

  /* ------------------------------- Données ------------------------------- */

  const loyersAReporter = useMemo(
    () =>
      [...loyers]
        .filter((l) => isReportable(l, moisServeur, anneeServeur))
        .sort(trierParContrat),
    [loyers, moisServeur, anneeServeur]
  );

  const loyersReportesTries = useMemo(
    () => [...loyersReportes].sort(trierParContrat),
    [loyersReportes]
  );

  const reportsAttente = useMemo(() => reports.filter((r) => r.etat_report === "En attente"), [reports]);
  const reportsValides = useMemo(() => reports.filter(reportValide), [reports]);
  const reportsAutres = useMemo(
    () => reports.filter((r) => r.etat_report !== "En attente" && !reportValide(r)),
    [reports]
  );
  const demandes = useMemo(() => [...reportsAttente, ...reportsAutres], [reportsAttente, reportsAutres]);

  const nbRetards = useMemo(() => loyersAReporter.filter(estRetard).length, [loyersAReporter]);
  const totalReste = useMemo(
    () => loyersAReporter.reduce((s, l) => s + toNumber(l.reste), 0),
    [loyersAReporter]
  );

  const plusieursLogements = logements.length > 1;
  const grouper = contratFiltre === "TOUS" && plusieursLogements;

  // Regroupe une liste d'éléments par contrat
  const grouperParContrat = useCallback(
    (items) => {
      if (!grouper) return [{ key: "unique", titre: null, items }];
      const map = new Map();
      items.forEach((it) => {
        const key = String(it.contrat || "sans-contrat");
        if (!map.has(key)) {
          const log = logementDe(it);
          map.set(key, {
            key,
            titre: log ? libelleLogement(log).titre : `Contrat ${it.contrat || ""}`,
            items: [],
          });
        }
        map.get(key).items.push(it);
      });
      return Array.from(map.values());
    },
    [grouper, logementDe, libelleLogement]
  );

  const groupesAReporter = useMemo(() => grouperParContrat(loyersAReporter), [grouperParContrat, loyersAReporter]);
  const groupesDemandes = useMemo(() => grouperParContrat(demandes), [grouperParContrat, demandes]);
  const groupesReportes = useMemo(() => {
    const tous = [
      ...loyersReportesTries.map((x) => ({ ...x, __type: "loyer" })),
      ...reportsValides.map((x) => ({ ...x, __type: "report" })),
    ];
    return grouperParContrat(tous);
  }, [grouperParContrat, loyersReportesTries, reportsValides]);

  /* -------------------------------- Actions -------------------------------- */

  // On vérifie numero + contrat, pas numero seul
  const dejaDemande = (loyer) =>
    reports.some(
      (r) =>
        String(r.loyer) === String(loyer.numero) &&
        (String(r.contrat || "") === "" ||
          String(r.contrat) === String(loyer.contrat || loyer.numero_contrat || "")) &&
        r.etat_report === "En attente"
    );

  const ouvrirModal = (loyer) => {
    setSelected(loyer);
    setMotif("");
    setDateReport(dansJours(15));
    setShowDatePicker(false);
    setShowModal(true);
  };

  const fermerModal = () => {
    if (sending) return;
    setShowDatePicker(false);
    setShowModal(false);
  };

  const envoyerReport = async () => {
    if (!selected) return;
    if (motif.trim().length < MOTIF_MIN) {
      return Alert.alert("Motif trop court", `Le motif doit contenir au moins ${MOTIF_MIN} caractères.`);
    }
    setSending(true);
    try {
      // Le contrat du loyer sélectionné, jamais le filtre
      const contratAEnvoyer = String(selected.contrat || selected.numero_contrat || "");
      const res = await fetch(API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          matricule: user?.matricule,
          loyer: selected.numero,
          contrat: contratAEnvoyer,
          motif_report: motif.trim(),
          date_report: dateVersSql(dateReport),
        }),
      });
      const text = await res.text();
      const json = JSON.parse(text);
      if (json.success) {
        setShowModal(false);
        setActiveTab("demandes");
        Alert.alert("Demande envoyée", "Votre demande de report est en attente de validation.");
        fetchData();
      } else {
        Alert.alert("Erreur", json.message || "Envoi impossible");
      }
    } catch (e) {
      Alert.alert("Erreur", "Envoi impossible. Vérifiez votre connexion.");
    } finally {
      setSending(false);
    }
  };

  /* --------------------------------- Rendu --------------------------------- */

  if (loading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={BLEU} />
        <Text style={styles.loadingText}>Chargement de vos loyers...</Text>
      </View>
    );
  }

  const motifValide = motif.trim().length >= MOTIF_MIN;

  const renderLoyer = (l) => {
    const retard = estRetard(l);
    const couleur = retard ? ROUGE : AMBRE;
    const fond = retard ? ROUGE_CLAIR : AMBRE_CLAIR;
    const montant = toNumber(l.montant);
    const avance = toNumber(l.avance);
    const pct = montant > 0 ? Math.min(100, Math.round((avance / montant) * 100)) : 0;
    const demande = dejaDemande(l);

    return (
      <View key={cleLoyer(l)} style={styles.card}>
        <View style={[styles.rail, { backgroundColor: couleur }]} />
        <View style={styles.cardBody}>
          <View style={styles.cardHead}>
            <View style={{ flex: 1 }}>
              <Text style={styles.mois}>{capitaliser(l.mois)} {l.annee}</Text>
              <Text style={styles.echeance}>Échéance le {formatDate(l.date_echeance)}</Text>
            </View>
            <View style={[styles.pill, { backgroundColor: fond }]}>
              <Text style={[styles.pillText, { color: couleur }]}>{l.etat}</Text>
            </View>
          </View>

          <ChipLogement texte={texteChip(l)} />

          <View style={styles.montants}>
            <View style={styles.montantBloc}>
              <Text style={styles.label}>Loyer</Text>
              <Text style={styles.val}>{formatMontant(l.montant)} FCFA</Text>
            </View>
            <View style={[styles.montantBloc, { alignItems: "flex-end" }]}>
              <Text style={styles.label}>Reste à payer</Text>
              <Text style={[styles.valGros, { color: couleur }]}>{formatMontant(l.reste)} FCFA</Text>
            </View>
          </View>

          {avance > 0 && (
            <View style={styles.progressWrap}>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${pct}%` }]} />
              </View>
              <Text style={styles.progressText}>
                {formatMontant(avance)} FCFA déjà payés ({pct} %)
              </Text>
            </View>
          )}

          <Text style={styles.numero}>Loyer n° {l.numero}</Text>

          {demande ? (
            <View style={styles.badgeAttente}>
              <Ionicons name="time-outline" size={15} color={AMBRE} />
              <Text style={styles.badgeAttenteText}>Demande de report en attente</Text>
            </View>
          ) : (
            <TouchableOpacity style={styles.btn} onPress={() => ouvrirModal(l)} activeOpacity={0.85}>
              <Ionicons name="calendar-outline" size={16} color="white" />
              <Text style={styles.btnText}>Demander un report</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  };

  const renderDemande = (r) => {
    const st = styleEtatReport(r.etat_report);
    return (
      <View key={"d-" + String(r.report_id || cleLoyer({ numero: r.loyer, contrat: r.contrat }))} style={styles.card}>
        <View style={[styles.rail, { backgroundColor: st.fg }]} />
        <View style={styles.cardBody}>
          <View style={styles.cardHead}>
            <View style={{ flex: 1 }}>
              <Text style={styles.mois}>Loyer {r.loyer}</Text>
              <Text style={styles.echeance}>Report souhaité le {formatDate(r.date_report)}</Text>
            </View>
            <View style={[styles.pill, { backgroundColor: st.bg, flexDirection: "row", gap: 4 }]}>
              <Ionicons name={st.icon} size={11} color={st.fg} />
              <Text style={[styles.pillText, { color: st.fg }]}>{r.etat_report}</Text>
            </View>
          </View>
          <ChipLogement texte={texteChip(r)} />
          {r.motif_report ? (
            <View style={styles.motifBox}>
              <Text style={styles.label}>Motif</Text>
              <Text style={styles.motifText}>{r.motif_report}</Text>
            </View>
          ) : null}
        </View>
      </View>
    );
  };

  const renderReporte = (it) => {
    if (it.__type === "loyer") {
      return (
        <View key={"lr-" + cleLoyer(it)} style={styles.card}>
          <View style={[styles.rail, { backgroundColor: BLEU }]} />
          <View style={styles.cardBody}>
            <View style={styles.cardHead}>
              <View style={{ flex: 1 }}>
                <Text style={styles.mois}>{capitaliser(it.mois)} {it.annee}</Text>
                <Text style={styles.echeance}>Échéance le {formatDate(it.date_echeance)}</Text>
              </View>
              <View style={[styles.pill, { backgroundColor: BLEU_CLAIR }]}>
                <Text style={[styles.pillText, { color: BLEU }]}>Reporté</Text>
              </View>
            </View>
            <ChipLogement texte={texteChip(it)} />
            <View style={styles.montants}>
              <View style={styles.montantBloc}>
                <Text style={styles.label}>Loyer n°</Text>
                <Text style={styles.val}>{it.numero}</Text>
              </View>
              <View style={[styles.montantBloc, { alignItems: "flex-end" }]}>
                <Text style={styles.label}>Reste</Text>
                <Text style={styles.valGros}>{formatMontant(it.reste)} FCFA</Text>
              </View>
            </View>
          </View>
        </View>
      );
    }
    const st = styleEtatReport(it.etat_report);
    return (
      <View key={"rv-" + String(it.report_id)} style={styles.card}>
        <View style={[styles.rail, { backgroundColor: VERT }]} />
        <View style={styles.cardBody}>
          <View style={styles.cardHead}>
            <View style={{ flex: 1 }}>
              <Text style={styles.mois}>Loyer {it.loyer}</Text>
              <Text style={styles.echeance}>Reporté au {formatDate(it.date_report)}</Text>
            </View>
            <View style={[styles.pill, { backgroundColor: st.bg }]}>
              <Text style={[styles.pillText, { color: st.fg }]}>{it.etat_report}</Text>
            </View>
          </View>
          <ChipLogement texte={texteChip(it)} />
          {it.motif_report ? (
            <View style={styles.motifBox}>
              <Text style={styles.label}>Motif</Text>
              <Text style={styles.motifText}>{it.motif_report}</Text>
            </View>
          ) : null}
        </View>
      </View>
    );
  };

  const contenuListe = (groupes, renderItem, vide) => {
    const total = groupes.reduce((s, g) => s + g.items.length, 0);
    if (total === 0) return vide;
    return groupes.map((g) => (
      <View key={g.key}>
        <EnteteGroupe titre={g.titre} nombre={g.items.length} />
        {g.items.map(renderItem)}
      </View>
    ));
  };

  const texteVide = contratFiltre === "TOUS" ? "pour vos logements" : "pour ce logement";

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={BLEU} />

      {/* ---------- En-tête ---------- */}
      <View style={styles.header}>
        <View style={styles.topBar}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} activeOpacity={0.8}>
            <Ionicons name="arrow-back" size={20} color="white" />
          </TouchableOpacity>
          <Text style={styles.topTitle}>Report de loyer</Text>
          <View style={{ width: 38, alignItems: "center" }}>
            {fetching && !refreshing ? <ActivityIndicator size="small" color="white" /> : null}
          </View>
        </View>

        <View style={styles.resume}>
          <Text style={styles.resumeLabel}>Loyers pouvant être reportés</Text>
          <Text style={styles.resumeMontant}>
            {formatMontant(totalReste)} <Text style={styles.resumeDevise}>FCFA</Text>
          </Text>
          <View style={styles.resumeStats}>
            <View style={styles.stat}>
              <Text style={styles.statNb}>{loyersAReporter.length}</Text>
              <Text style={styles.statLabel}>à reporter</Text>
            </View>
            <View style={styles.statSep} />
            <View style={styles.stat}>
              <Text style={styles.statNb}>{nbRetards}</Text>
              <Text style={styles.statLabel}>en retard</Text>
            </View>
            <View style={styles.statSep} />
            <View style={styles.stat}>
              <Text style={styles.statNb}>{reportsAttente.length}</Text>
              <Text style={styles.statLabel}>demandes</Text>
            </View>
          </View>
        </View>
      </View>

      {/* ---------- Filtre par logement (2+ contrats actifs) ---------- */}
      {plusieursLogements && (
        <View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filtreRow}
          >
            <TouchableOpacity
              onPress={() => setContratFiltre("TOUS")}
              style={[styles.filtreBtn, contratFiltre === "TOUS" && styles.filtreBtnActif]}
              activeOpacity={0.85}
            >
              <Text style={[styles.filtreText, contratFiltre === "TOUS" && styles.filtreTextActif]}>
                Tous les logements
              </Text>
            </TouchableOpacity>

            {logements.map((l, idx) => {
              const info = libelleLogement(l);
              const actif = contratFiltre === info.numero;
              return (
                <TouchableOpacity
                  key={`filtre-${info.numero || idx}`}
                  onPress={() => setContratFiltre(info.numero)}
                  style={[styles.filtreBtn, actif && styles.filtreBtnActif]}
                  activeOpacity={0.85}
                >
                  <Ionicons name="home" size={13} color={actif ? "white" : BLEU} />
                  <Text
                    style={[styles.filtreText, actif && styles.filtreTextActif]}
                    numberOfLines={1}
                  >
                    {info.titre || `Contrat ${info.numero}`}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}

      {/* ---------- Onglets ---------- */}
      <View style={styles.tabs}>
        {[
          { id: "attente", label: "À reporter", n: loyersAReporter.length },
          { id: "demandes", label: "Demandes", n: demandes.length },
          { id: "reporte", label: "Reportés", n: loyersReportesTries.length + reportsValides.length },
        ].map((t) => {
          const actif = activeTab === t.id;
          return (
            <TouchableOpacity
              key={t.id}
              style={[styles.tab, actif && styles.tabActive]}
              onPress={() => setActiveTab(t.id)}
              activeOpacity={0.85}
            >
              <Text style={[styles.tabText, actif && styles.tabTextActive]}>{t.label}</Text>
              <View style={[styles.tabBadge, actif && styles.tabBadgeActive]}>
                <Text style={[styles.tabBadgeText, actif && styles.tabBadgeTextActive]}>{t.n}</Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* ---------- Liste ---------- */}
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 14, paddingTop: 4, paddingBottom: 110 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[BLEU]} />}
        showsVerticalScrollIndicator={false}
      >
        {erreur ? (
          <View style={styles.erreurBox}>
            <Ionicons name="alert-circle" size={20} color={ROUGE} />
            <Text style={styles.erreurText}>{erreur}</Text>
            <TouchableOpacity onPress={fetchData} style={styles.erreurBtn} activeOpacity={0.85}>
              <Text style={styles.erreurBtnText}>Réessayer</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {activeTab === "attente" &&
          contenuListe(
            groupesAReporter,
            renderLoyer,
            <Vide
              icone="checkmark-circle"
              couleur={VERT}
              titre="Aucun loyer à reporter"
              sous={`Aucun loyer en retard ou en attente du mois en cours ${texteVide}.`}
            />
          )}

        {activeTab === "demandes" &&
          contenuListe(
            groupesDemandes,
            renderDemande,
            <Vide
              icone="document-text-outline"
              couleur={GRIS_CLAIR}
              titre="Aucune demande en cours"
              sous="Vos demandes de report apparaîtront ici."
            />
          )}

        {activeTab === "reporte" &&
          contenuListe(
            groupesReportes,
            renderReporte,
            <Vide
              icone="calendar-outline"
              couleur={GRIS_CLAIR}
              titre="Aucun loyer reporté"
              sous={`Aucun report validé ${texteVide}.`}
            />
          )}
      </ScrollView>

      {/* ---------- Fenêtre de report (couche dans l'écran, pas de <Modal>) ---------- */}
      {showModal && (
        <KeyboardAvoidingView style={styles.overlay} behavior="padding">
          <Pressable style={styles.backdrop} onPress={fermerModal} />

          <View style={styles.modal}>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              bounces={false}
            >
              <View style={styles.handle} />
              <Text style={styles.modalTitle}>Demander un report</Text>

              <View style={styles.modalRecap}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.recapMois}>
                    {capitaliser(selected?.mois)} {selected?.annee}
                  </Text>
                  <Text style={styles.recapSub}>Loyer n° {selected?.numero}</Text>
                  {selected ? <Text style={styles.recapSub} numberOfLines={1}>{texteChip(selected)}</Text> : null}
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <Text style={styles.recapSub}>Reste</Text>
                  <Text style={styles.recapReste}>{formatMontant(selected?.reste)} FCFA</Text>
                </View>
              </View>

              <Text style={styles.inputLabel}>Date de report souhaitée</Text>
              <TouchableOpacity
                style={styles.dateInput}
                onPress={() => setShowDatePicker(true)}
                activeOpacity={0.85}
              >
                <Ionicons name="calendar" size={18} color={BLEU} />
                <Text style={styles.dateText}>{dateReport.toLocaleDateString("fr-FR")}</Text>
                <Ionicons name="chevron-down" size={16} color={GRIS_CLAIR} />
              </TouchableOpacity>

              {showDatePicker && (
                <DateTimePicker
                  value={dateReport}
                  mode="date"
                  minimumDate={new Date()}
                  display={Platform.OS === "ios" ? "spinner" : "default"}
                  onChange={(e, d) => {
                    setShowDatePicker(Platform.OS === "ios");
                    if (d) setDateReport(d);
                  }}
                />
              )}

              <Text style={styles.inputLabel}>Motif du report</Text>
              <TextInput
                value={motif}
                onChangeText={setMotif}
                multiline
                placeholder="Expliquez brièvement votre situation..."
                placeholderTextColor={GRIS_CLAIR}
                style={[styles.textarea, motif.length > 0 && !motifValide && styles.textareaErreur]}
              />
              <Text style={[styles.compteur, motifValide && { color: VERT }]}>
                {motifValide
                  ? "Motif valide"
                  : `${motif.trim().length}/${MOTIF_MIN} caractères minimum`}
              </Text>

              <TouchableOpacity
                style={[styles.btnValider, (sending || !motifValide) && { opacity: 0.55 }]}
                onPress={envoyerReport}
                disabled={sending || !motifValide}
                activeOpacity={0.85}
              >
                {sending ? (
                  <ActivityIndicator color="white" />
                ) : (
                  <>
                    <Ionicons name="send" size={16} color="white" />
                    <Text style={styles.btnValiderText}>Envoyer la demande</Text>
                  </>
                )}
              </TouchableOpacity>

              <TouchableOpacity style={styles.btnAnnuler} onPress={fermerModal} disabled={sending}>
                <Text style={styles.btnAnnulerText}>Annuler</Text>
              </TouchableOpacity>

              <Text style={styles.info}>Votre demande sera étudiée. État initial : En attente.</Text>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      )}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/*  Styles                                                             */
/* ------------------------------------------------------------------ */

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: FOND },

  loading: { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: FOND },
  loadingText: { marginTop: 10, color: GRIS, fontWeight: "600" },

  /* En-tête */
  header: {
    backgroundColor: BLEU,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    paddingBottom: 20,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingTop: Platform.OS === "android" ? (StatusBar.currentHeight || 24) + 10 : 54,
    paddingBottom: 10,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(255,255,255,0.18)",
    justifyContent: "center",
    alignItems: "center",
  },
  topTitle: { fontSize: 16, fontWeight: "800", color: "white" },

  resume: { paddingHorizontal: 20, paddingTop: 6 },
  resumeLabel: { fontSize: 12, color: "rgba(255,255,255,0.8)", fontWeight: "600" },
  resumeMontant: { fontSize: 32, fontWeight: "900", color: "white", marginTop: 2 },
  resumeDevise: { fontSize: 15, fontWeight: "700", color: "rgba(255,255,255,0.85)" },
  resumeStats: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: BLEU_FONCE,
    borderRadius: 14,
    paddingVertical: 10,
    marginTop: 14,
  },
  stat: { flex: 1, alignItems: "center" },
  statNb: { fontSize: 18, fontWeight: "900", color: "white" },
  statLabel: { fontSize: 10, color: "rgba(255,255,255,0.75)", marginTop: 1, fontWeight: "600" },
  statSep: { width: 1, height: 26, backgroundColor: "rgba(255,255,255,0.2)" },

  /* Filtre logements */
  filtreRow: { paddingHorizontal: 14, paddingTop: 14, paddingBottom: 2, gap: 8 },
  filtreBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "white",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 20,
    paddingHorizontal: 13,
    paddingVertical: 8,
  },
  filtreBtnActif: { backgroundColor: BLEU, borderColor: BLEU },
  filtreText: { fontSize: 12, fontWeight: "700", color: "#334155", maxWidth: 190 },
  filtreTextActif: { color: "white" },

  /* Onglets */
  tabs: {
    flexDirection: "row",
    backgroundColor: "white",
    padding: 5,
    marginHorizontal: 14,
    marginVertical: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E8EEF6",
    gap: 4,
  },
  tab: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 6,
  },
  tabActive: { backgroundColor: BLEU },
  tabText: { fontSize: 12, fontWeight: "700", color: GRIS },
  tabTextActive: { color: "white" },
  tabBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "#E8EEF6",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 5,
  },
  tabBadgeActive: { backgroundColor: "rgba(255,255,255,0.25)" },
  tabBadgeText: { fontSize: 10, fontWeight: "800", color: GRIS },
  tabBadgeTextActive: { color: "white" },

  /* Groupes */
  groupeHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: BLEU_CLAIR,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 9,
    marginBottom: 10,
    marginTop: 6,
  },
  groupeIcone: {
    width: 24,
    height: 24,
    borderRadius: 8,
    backgroundColor: BLEU,
    alignItems: "center",
    justifyContent: "center",
  },
  groupeTitle: { flex: 1, fontSize: 12, fontWeight: "800", color: BLEU },
  groupeCount: { backgroundColor: BLEU, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 },
  groupeCountText: { color: "white", fontSize: 11, fontWeight: "800" },

  /* Cartes */
  card: {
    flexDirection: "row",
    backgroundColor: "white",
    borderRadius: 16,
    marginBottom: 12,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#EAF0F7",
    elevation: 1,
  },
  rail: { width: 5 },
  cardBody: { flex: 1, padding: 14 },
  cardHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 8 },
  mois: { fontSize: 15, fontWeight: "800", color: ENCRE },
  echeance: { fontSize: 11, color: GRIS, marginTop: 3 },
  pill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20, alignItems: "center" },
  pillText: { fontSize: 10, fontWeight: "800" },

  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: BLEU_CLAIR,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
    marginTop: 10,
    alignSelf: "flex-start",
    maxWidth: "100%",
  },
  chipText: { fontSize: 10, fontWeight: "700", color: BLEU, flexShrink: 1 },

  montants: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    marginTop: 12,
  },
  montantBloc: { gap: 2 },
  label: { fontSize: 11, color: GRIS_CLAIR, fontWeight: "600" },
  val: { fontSize: 13, fontWeight: "800", color: ENCRE },
  valGros: { fontSize: 17, fontWeight: "900", color: ENCRE },

  progressWrap: { marginTop: 12 },
  progressTrack: { height: 6, borderRadius: 3, backgroundColor: "#E8EEF6", overflow: "hidden" },
  progressFill: { height: 6, borderRadius: 3, backgroundColor: VERT },
  progressText: { fontSize: 10, color: GRIS, marginTop: 5 },

  numero: { fontSize: 10, color: GRIS_CLAIR, marginTop: 12 },

  motifBox: { marginTop: 12, backgroundColor: "#F8FAFC", borderRadius: 10, padding: 10, gap: 3 },
  motifText: { fontSize: 12, color: "#334155", lineHeight: 17 },

  badgeAttente: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: AMBRE_CLAIR,
    paddingVertical: 10,
    borderRadius: 10,
    marginTop: 12,
  },
  badgeAttenteText: { fontSize: 11, fontWeight: "700", color: "#92400E" },

  btn: {
    backgroundColor: BLEU,
    height: 42,
    borderRadius: 12,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 7,
    marginTop: 12,
  },
  btnText: { color: "white", fontWeight: "800", fontSize: 12 },

  /* États vides / erreur */
  empty: { alignItems: "center", marginTop: 50, gap: 10 },
  emptyIcone: { width: 80, height: 80, borderRadius: 40, alignItems: "center", justifyContent: "center" },
  emptyText: { color: ENCRE, fontWeight: "800", fontSize: 15, marginTop: 4 },
  emptySub: { fontSize: 12, color: GRIS, textAlign: "center", paddingHorizontal: 30, lineHeight: 18 },

  erreurBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: ROUGE_CLAIR,
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  erreurText: { flex: 1, fontSize: 12, color: "#991B1B" },
  erreurBtn: { backgroundColor: ROUGE, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6 },
  erreurBtnText: { color: "white", fontSize: 11, fontWeight: "800" },

  /* Fenêtre de report */
  overlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "flex-end",
    backgroundColor: "rgba(15,23,42,0.45)",
  },
  backdrop: { ...StyleSheet.absoluteFillObject },
  modal: {
    backgroundColor: "white",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 18,
    paddingBottom: 30,
    maxHeight: "90%",
  },
  handle: {
    width: 40,
    height: 4,
    backgroundColor: "#E2E8F0",
    borderRadius: 2,
    alignSelf: "center",
    marginBottom: 14,
  },
  modalTitle: { fontSize: 17, fontWeight: "900", color: ENCRE },
  modalRecap: {
    flexDirection: "row",
    gap: 10,
    backgroundColor: BLEU_CLAIR,
    borderRadius: 14,
    padding: 12,
    marginTop: 12,
  },
  recapMois: { fontSize: 14, fontWeight: "800", color: ENCRE },
  recapSub: { fontSize: 11, color: GRIS, marginTop: 2 },
  recapReste: { fontSize: 15, fontWeight: "900", color: ROUGE, marginTop: 2 },

  inputLabel: { fontSize: 12, fontWeight: "700", color: "#334155", marginTop: 16, marginBottom: 6 },
  dateInput: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 50,
  },
  dateText: { flex: 1, marginLeft: 10, fontSize: 14, fontWeight: "700", color: ENCRE },
  textarea: {
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 12,
    padding: 12,
    minHeight: 96,
    textAlignVertical: "top",
    fontSize: 14,
    color: ENCRE,
  },
  textareaErreur: { borderColor: "#FCA5A5" },
  compteur: { fontSize: 11, color: GRIS_CLAIR, marginTop: 6, textAlign: "right" },

  btnValider: {
    backgroundColor: BLEU,
    height: 48,
    borderRadius: 12,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
    marginTop: 14,
  },
  btnValiderText: { color: "white", fontWeight: "800", fontSize: 13 },
  btnAnnuler: { alignItems: "center", paddingVertical: 12, marginTop: 4 },
  btnAnnulerText: { color: GRIS, fontWeight: "700", fontSize: 12 },
  info: { fontSize: 10, color: GRIS_CLAIR, textAlign: "center", marginTop: 4 },
});