import React, {
    useContext,
    useEffect,
    useState,
    useCallback,
    useMemo
} from "react";
import {
    View,
    Text,
    StyleSheet,
    FlatList,
    TouchableOpacity,
    ActivityIndicator,
    RefreshControl,
    Modal,
    TextInput,
    Pressable,
    Alert,
    ScrollView
} from "react-native";
import {
    Ionicons
} from '@expo/vector-icons';
import {
    GlobalContext
} from "../../config/globaluser";

const BLEU = '#275edd';
const BLEU_FONCE = '#1b43a8';
const BLEU_CLAIR = '#EEF4FF';
const ROUGE = '#DC2626';
const ROUGE_CLAIR = '#FEF2F2';
const NB_APERCU = 5;

const fmt = (n) => (parseFloat(n) || 0).toLocaleString('fr-FR');

const fmtDate = (d, long = false) => {
    if (!d) return '';
    const dt = new Date(d);
    if (isNaN(dt.getTime())) return d;
    return dt.toLocaleDateString('fr-FR', { day: '2-digit', month: long ? 'long' : 'short', year: 'numeric' });
};

const capitaliser = (s) => {
    const t = String(s || '');
    return t.charAt(0).toUpperCase() + t.slice(1);
};

const toNum = (v) => parseFloat(String(v ?? '0').replace(/[^\d.-]/g, '')) || 0;

// ✅ Reste réel du loyer : reste si > 0, sinon montant - avance
const resteLoyer = (l) => {
    if (!l) return 0;
    const reste = toNum(l.reste);
    if (reste > 0) return reste;
    const calcul = toNum(l.montant) - toNum(l.avance);
    return calcul > 0 ? calcul : 0;
};

const getContratDuLoyer = (l) => {
    if (!l) return [];
    return [
        l.numero_contrat,
        l.contrat,
        l.contrat_numero,
        l.num_contrat,
        l.local,
        l.numero_local,
        l.local_code,
        l.local_intitule,
        l.intitule_local,
    ].filter(Boolean).map((v) => String(v));
};

const clesLogement = (logement) => {
    if (!logement) return [];
    return [
        logement.numero,
        logement.numero_contrat,
        logement.contrat,
        logement.local_code,
        logement.local,
        logement.intitule_local,
        logement.code,
    ].filter(Boolean).map((v) => String(v));
};

const estPenaliteEnAttente = (p) => {
    const e = String(p?.etat || '').toLowerCase().trim();
    return e === '' || e === 'en attente' || e === 'attente' || e === 'en cours';
};

export default function Loyer({ navigation }) {

    const { user } = useContext(GlobalContext);

    const [logements, setLogements] = useState([]);
    const [indexLogement, setIndexLogement] = useState(0);
    const logementActif = logements[indexLogement] || null;

    const [loyers, setLoyers] = useState([]);
    const [charges, setCharges] = useState([]);
    const [penalites, setPenalites] = useState([]);
    const [filter, setFilter] = useState('tous');
    const [showAll, setShowAll] = useState(false);
    const [expandedId, setExpandedId] = useState(null);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [solde, setSolde] = useState(0);

    const [showPayModal, setShowPayModal] = useState(false);
    const [selectedLoyer, setSelectedLoyer] = useState(null);
    const [montant, setMontant] = useState("");
    const [paying, setPaying] = useState(false);

    const [penaliteSeuleId, setPenaliteSeuleId] = useState(null);

    const fetchLogements = async () => {
        try {
            const res = await fetch(`https://sidneyespace.net/paiement/mon-logement.php?matricule=${user?.matricule || ''}`);
            const json = await res.json();
            if (json.success) {
                const liste = json.logements && json.logements.length > 0
                    ? json.logements
                    : (json.logement ? [json.logement] : []);
                setLogements(liste);
            }
        } catch (e) {}
    };

    const fetchLoyers = async () => {
        try {
            const res = await fetch(`https://sidneyespace.net/paiement/info-loyer.php?matricule=${user?.matricule}`);
            const json = await res.json();
            if (json.success) {
                const norm = (json.loyers || []).map(l => ({
                    ...l,
                    numero: l.numero || l.loyer_numero || l.id_loyer || l.id,
                    timestamp: new Date(l.date_echeance).getTime() || 0
                }));
                norm.sort((a, b) => a.timestamp - b.timestamp);
                setLoyers(norm);
                setCharges(json.charges || []);
                setPenalites(json.penalites || []);
                if (json.solde !== undefined) setSolde(parseFloat(json.solde));
                else if (json.loyers[0]?.solde_compte) setSolde(parseFloat(json.loyers[0].solde_compte));
            }
        } catch (e) { console.log(e); }
        finally { setLoading(false); setRefreshing(false); }
    };

    const fetchSolde = async () => {
        try {
            const res = await fetch(`https://sidneyespace.net/paiement/get-solde.php?matricule=${user?.matricule}`);
            const json = await res.json();
            if (json.success) setSolde(parseFloat(json.solde));
        } catch (e) {}
    };

    useEffect(() => { fetchLogements(); fetchLoyers(); fetchSolde(); }, []);

    const onRefresh = useCallback(() => {
        setRefreshing(true);
        fetchLogements();
        fetchLoyers();
        fetchSolde();
    }, []);

    const getEtat = (etat) => {
        const e = (etat || '').toLowerCase();
        if (e === 'payer' || e.includes('payé') || e.includes('paye')) return { bg: '#22C55E', light: '#DCFCE7', icon: 'checkmark-circle', label: 'Payé', key: 'paye', paye: true };
        if (e.includes('retard')) return { bg: '#EF4444', light: '#FEF2F2', icon: 'alert-circle', label: 'En retard', key: 'retard', paye: false };
        if (e.includes('partiel')) return { bg: '#F59E0B', light: '#FFFBEB', icon: 'pie-chart', label: 'Partiel', key: 'partiel', paye: false };
        return { bg: '#94A3B8', light: '#F1F5F9', icon: 'time', label: 'En attente', key: 'attente', paye: false };
    };

    // --- PÉNALITÉ D'UN LOYER ---
    // ✅ 10% DU RESTE, pas du montant total
    // Priorité 1 : ligne En attente déjà enregistrée en base
    // Priorité 2 : 10% du reste si En retard ou Partiel dépassé
    const penalitePour = useCallback((loyer) => {
        if (!loyer) return 0;

        const enBase = penalites.find((p) => String(p.loyer) === String(loyer.numero) && estPenaliteEnAttente(p));
        if (enBase) return toNum(enBase.montant);

        if (getEtat(loyer.loyer_etat).paye) return 0;

        const e = String(loyer.loyer_etat || '').toLowerCase();
        const aujourdHui = new Date();
        aujourdHui.setHours(0, 0, 0, 0);
        const echeance = new Date(loyer.date_echeance);
        const partielEnRetard = e.includes('partiel') && !isNaN(echeance.getTime()) && echeance < aujourdHui;

        if (e.includes('retard') || partielEnRetard) {
            const reste = resteLoyer(loyer);
            if (reste <= 0) return 0;
            return Math.round(reste * 0.10);
        }
        return 0;
    }, [penalites]);

    const loyersLogement = useMemo(() => {
        if (!logementActif) return loyers;
        const cles = clesLogement(logementActif);
        const filtres = loyers.filter((l) => {
            const vals = getContratDuLoyer(l);
            return vals.some((v) => cles.includes(v));
        });
        return filtres.length > 0 ? filtres : loyers;
    }, [loyers, logementActif]);

    const chargesLogement = useMemo(() => {
        if (!logementActif) return charges;
        const cles = clesLogement(logementActif);
        const mandatLogement = logementActif.mandat || logementActif.mandat_numero || logementActif.numero_mandat;
        return charges.filter((c) => {
            if (c.contrat && cles.includes(String(c.contrat))) return true;
            if (!c.contrat && mandatLogement && String(c.mandat) === String(mandatLogement)) return true;
            return false;
        });
    }, [charges, logementActif]);

    const penalitesEnAttente = useMemo(() => {
        const cles = clesLogement(logementActif);
        return penalites.filter((p) => {
            if (!estPenaliteEnAttente(p)) return false;
            if (!logementActif) return true;
            if (p.contrat && cles.includes(String(p.contrat))) return true;
            if (p.loyer && loyersLogement.some((l) => String(l.numero) === String(p.loyer))) return true;
            if (!p.contrat && !p.loyer) return true;
            return false;
        });
    }, [penalites, logementActif, loyersLogement]);

    const totalPenalitesEnAttente = penalitesEnAttente.reduce((s, p) => s + toNum(p.montant), 0);

    // ✅ CHARGES : TOUJOURS TOUTES COCHÉES, IMPOSSIBLE DE DÉCOCHER
    const totalCharges = useMemo(() => {
        return chargesLogement.reduce((s, c) => s + toNum(c.montant), 0);
    }, [chargesLogement]);

    const penaliteSelection = selectedLoyer ? penalitePour(selectedLoyer) : 0;
    // ✅ PÉNALITÉ : TOUJOURS PAYÉE SI ELLE EXISTE
    const penaliteAPayer = penaliteSelection;
    const resteSelection = penaliteSeuleId ? 0 : (selectedLoyer ? resteLoyer(selectedLoyer) : 0);

    // ✅ TOTAL OBLIGATOIRE = pénalité + charges (même en paiement partiel)
    const totalObligatoire = penaliteSeuleId
        ? penaliteSelection
        : (penaliteAPayer + totalCharges);

    // Total complet = loyer + pénalité + charges
    const totalModal = resteSelection + penaliteAPayer + (penaliteSeuleId ? 0 : totalCharges);
    // Montant saisi nettoyé
    const montantSaisi = toNum(montant.replace(/\D/g, ""));
    // Part qui ira réellement au loyer après déduction des obligatoires
    const montantLoyerCalcule = penaliteSeuleId
        ? 0
        : Math.max(0, montantSaisi - totalObligatoire);

    const counts = useMemo(() => ({
        tous: loyersLogement.length,
        attente: loyersLogement.filter(l => getEtat(l.loyer_etat).key === 'attente').length,
        retard: loyersLogement.filter(l => getEtat(l.loyer_etat).key === 'retard').length,
        partiel: loyersLogement.filter(l => getEtat(l.loyer_etat).key === 'partiel').length,
        paye: loyersLogement.filter(l => getEtat(l.loyer_etat).key === 'paye').length,
    }), [loyersLogement]);

    const premierImpayeIndex = loyersLogement.findIndex(l => !getEtat(l.loyer_etat).paye);
    const prochain = premierImpayeIndex >= 0 ? loyersLogement[premierImpayeIndex] : null;
    const penaliteProchain = prochain ? penalitePour(prochain) : 0;

    const historique = useMemo(
        () => loyersLogement.filter(l => filter === 'tous' ? true : getEtat(l.loyer_etat).key === filter),
        [loyersLogement, filter]
    );
    const affiches = showAll ? historique : historique.slice(0, NB_APERCU);

    const choisirLogement = (index) => {
        setIndexLogement(index);
        setFilter('tous');
        setShowAll(false);
        setExpandedId(null);
    };

    const openPayModal = (loyer) => {
        setSelectedLoyer(loyer);
        setPenaliteSeuleId(null);
        const reste = resteLoyer(loyer);
        const pen = penalitePour(loyer);
        const ch = chargesLogement.reduce((s, c) => s + toNum(c.montant), 0);
        // Par défaut : total complet. L'utilisateur peut diminuer, mais pas sous pénalité + charges.
        setMontant(String(reste + pen + ch));
        setShowPayModal(true);
    };

    const openPayModalPenalite = (penalite) => {
        const loyerLie = loyers.find((l) => String(l.numero) === String(penalite.loyer));
        const loyerPourModal = loyerLie || {
            numero: penalite.loyer,
            mois: penalite.periode || '',
            annee: '',
            reste: 0,
            montant: 0,
            loyer_etat: 'Payer',
            local_intitule: logementActif?.intitule_local || '',
            date_echeance: penalite.date || ''
        };
        setSelectedLoyer(loyerPourModal);
        setPenaliteSeuleId(String(penalite.penalite_id));
        setMontant(String(toNum(penalite.montant)));
        setShowPayModal(true);
    };

    const handleValiderPaiement = async () => {
        const montantClean = montant.replace(/\D/g, "");
        const montantNum = parseInt(montantClean || "0", 10);

        if (!montantClean || montantNum < 5) {
            Alert.alert("Erreur", "Montant minimum 5 FCFA");
            return;
        }

        // ✅ RÈGLE OBLIGATOIRE : montant >= pénalité + charges, même en partiel
        if (montantNum < totalObligatoire) {
            Alert.alert(
                "Montant insuffisant",
                `Vous devez payer obligatoirement toute la pénalité + toutes les charges.\n\nPénalité : ${fmt(penaliteAPayer)} FCFA\nCharges : ${fmt(penaliteSeuleId ? 0 : totalCharges)} FCFA\n\nMinimum à payer : ${fmt(totalObligatoire)} FCFA.\n\nMême si vous ne payez pas tout le loyer, la pénalité et les charges doivent être payées en totalité.`
            );
            return;
        }

        if (montantNum > totalModal) {
            Alert.alert(
                "Montant trop élevé",
                `Le total maximum à payer est de ${fmt(totalModal)} FCFA (loyer ${fmt(resteSelection)} + pénalité ${fmt(penaliteAPayer)} + charges ${fmt(penaliteSeuleId ? 0 : totalCharges)}).`
            );
            return;
        }

        if (montantNum > solde) {
            Alert.alert("Solde insuffisant", `Votre solde est de ${solde.toLocaleString()} FCFA. Veuillez recharger.`, [
                { text: "Recharger", onPress: () => { setShowPayModal(false); navigation.navigate('Recharge'); } },
                { text: "OK", style: "cancel" }
            ]);
            return;
        }

        setPaying(true);
        try {
            const res = await fetch(`https://sidneyespace.net/paiement/paiement.php`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    matricule: user?.matricule,
                    id_loyer: selectedLoyer.numero,
                    montant: montantClean,
                    // ✅ Le serveur recalcule lui-même, mais on envoie la répartition exacte
                    montant_loyer: montantLoyerCalcule,
                    montant_penalite: penaliteAPayer,
                    montant_charges: penaliteSeuleId ? 0 : totalCharges,
                    payer_penalite: penaliteAPayer > 0,
                    payer_charges: !penaliteSeuleId && totalCharges > 0,
                    charge_ids: penaliteSeuleId ? [] : chargesLogement.map((c) => c.id)
                })
            });
            const json = await res.json();
            if (json.success) {
                Alert.alert("Succès", `Paiement de ${montantNum.toLocaleString()} FCFA effectué.\nPénalité payée : ${fmt(penaliteAPayer)} FCFA\nCharges payées : ${fmt(penaliteSeuleId ? 0 : totalCharges)} FCFA\nLoyer payé : ${fmt(montantLoyerCalcule)} FCFA\nNouveau solde: ${parseFloat(json.nouveau_solde).toLocaleString()} FCFA`);
                setShowPayModal(false);
                setMontant("");
                setPenaliteSeuleId(null);
                fetchLoyers();
                fetchSolde();
            } else {
                Alert.alert("Erreur", json.message || "Paiement échoué");
            }
        } catch (e) {
            Alert.alert("Erreur", e.message);
        } finally { setPaying(false); }
    };

    const renderListHeader = () => {
        const st = prochain ? getEtat(prochain.loyer_etat) : null;
        const montantTotal = prochain ? parseFloat(prochain.montant) || 0 : 0;
        const avance = prochain ? parseFloat(prochain.avance) || 0 : 0;
        const pct = montantTotal > 0 ? Math.min(100, Math.round((avance / montantTotal) * 100)) : 0;
        const totalAPayerProchain = prochain ? resteLoyer(prochain) + penaliteProchain + totalCharges : 0;

        return (
            <View>

                {/* ===== SÉLECTEUR DE LOGEMENT (2+ contrats actifs) ===== */}
                {logements.length > 1 && (
                    <View
                        style={styles.selecteurWrap}
                    >
                        <Text
                            style={styles.selecteurLabel}
                        >
                            {logements.length} logements actifs
                        </Text>
                        <ScrollView
                            horizontal
                            showsHorizontalScrollIndicator={false}
                            contentContainerStyle={styles.selecteurList}
                        >
                            {logements.map((item, index) => (
                                <TouchableOpacity
                                    key={item.numero}
                                    onPress={() => choisirLogement(index)}
                                    style={[
                                        styles.chipLogement,
                                        index === indexLogement && styles.chipLogementActif
                                    ]}
                                >
                                    <Ionicons
                                        name="home"
                                        size={14}
                                        color={index === indexLogement ? 'white' : BLEU}
                                    />
                                    <View>
                                        <Text
                                            style={[
                                                styles.chipLogementText,
                                                index === indexLogement && styles.chipLogementTextActif
                                            ]}
                                            numberOfLines={1}
                                        >
                                            {item.intitule_local || item.local_code || item.numero}
                                        </Text>
                                        <Text
                                            style={[
                                                styles.chipLogementSub,
                                                index === indexLogement && styles.chipLogementSubActif
                                            ]}
                                            numberOfLines={1}
                                        >
                                            {item.quartier || item.ville || item.numero}
                                        </Text>
                                    </View>
                                </TouchableOpacity>
                            ))}
                        </ScrollView>
                    </View>
                )}

                {/* ===== CARTE DU PROCHAIN LOYER ===== */}
                {prochain ? (
                    <View
                        style={styles.hero}
                    >
                        <View
                            style={styles.cercleGrand}
                        />
                        <View
                            style={styles.cercleMoyen}
                        />

                        <View
                            style={styles.heroTop}
                        >
                            <View
                                style={{ flex: 1 }}
                            >
                                <Text
                                    style={styles.heroLabel}
                                    numberOfLines={1}
                                >
                                    Loyer de {capitaliser(prochain.mois)} {prochain.annee}
                                </Text>
                                <Text
                                    style={styles.heroMontant}
                                >
                                    {fmt(resteLoyer(prochain))} <Text style={styles.heroDevise}>FCFA</Text>
                                </Text>
                            </View>
                            <View
                                style={styles.heroBadge}
                            >
                                <Ionicons
                                    name={st.icon}
                                    size={12}
                                    color={st.bg}
                                />
                                <Text
                                    style={[
                                        styles.heroBadgeText,
                                        { color: st.bg }
                                    ]}
                                >
                                    {st.label}
                                </Text>
                            </View>
                        </View>

                        {logementActif && (
                            <View
                                style={styles.heroLigne}
                            >
                                <Ionicons
                                    name="home"
                                    size={13}
                                    color="rgba(255,255,255,0.85)"
                                />
                                <Text
                                    style={styles.heroLigneText}
                                    numberOfLines={1}
                                >
                                    {logementActif.intitule_local || logementActif.local_code} - {logementActif.quartier || ''} {logementActif.ville || ''}
                                </Text>
                            </View>
                        )}

                        <View
                            style={styles.heroLigne}
                        >
                            <Ionicons
                                name="calendar-outline"
                                size={13}
                                color="rgba(255,255,255,0.85)"
                            />
                            <Text
                                style={styles.heroLigneText}
                            >
                                Échéance : {fmtDate(prochain.date_echeance, true)}
                            </Text>
                        </View>

                        {avance > 0 && (
                            <View
                                style={styles.heroProgressWrap}
                            >
                                <View
                                    style={styles.heroProgressTrack}
                                >
                                    <View
                                        style={[
                                            styles.heroProgressFill,
                                            { width: `${pct}%` }
                                        ]}
                                    />
                                </View>
                                <Text
                                    style={styles.heroProgressText}
                                >
                                    {fmt(avance)} réglés ({pct}%)
                                </Text>
                            </View>
                        )}

                        {/* Détail du montant à payer */}
                        <View
                            style={styles.heroDetail}
                        >
                            <View
                                style={styles.heroDetailRow}
                            >
                                <Text
                                    style={styles.heroDetailLabel}
                                >
                                    Loyer restant
                                </Text>
                                <Text
                                    style={styles.heroDetailValue}
                                >
                                    {fmt(resteLoyer(prochain))} FCFA
                                </Text>
                            </View>
                            {penaliteProchain > 0 && (
                                <View
                                    style={styles.heroDetailRow}
                                >
                                    <Text
                                        style={styles.heroDetailLabel}
                                    >
                                        Pénalité (10% du reste)
                                    </Text>
                                    <Text
                                        style={[
                                            styles.heroDetailValue,
                                            { color: '#FECACA' }
                                        ]}
                                    >
                                        + {fmt(penaliteProchain)} FCFA
                                    </Text>
                                </View>
                            )}
                            {totalCharges > 0 && (
                                <View
                                    style={styles.heroDetailRow}
                                >
                                    <Text
                                        style={styles.heroDetailLabel}
                                    >
                                        Charges fixes
                                    </Text>
                                    <Text
                                        style={styles.heroDetailValue}
                                    >
                                        + {fmt(totalCharges)} FCFA
                                    </Text>
                                </View>
                            )}
                            <View
                                style={styles.heroDetailSep}
                            />
                            <View
                                style={styles.heroDetailRow}
                            >
                                <Text
                                    style={styles.heroTotalLabel}
                                >
                                    Total à payer
                                </Text>
                                <Text
                                    style={styles.heroTotalValue}
                                >
                                    {fmt(totalAPayerProchain)} FCFA
                                </Text>
                            </View>
                        </View>

                        <TouchableOpacity
                            activeOpacity={0.85}
                            style={styles.heroBtn}
                            onPress={() => openPayModal(prochain)}
                        >
                            <Ionicons
                                name="wallet"
                                size={16}
                                color={BLEU}
                            />
                            <Text
                                style={styles.heroBtnText}
                            >
                                Payer le loyer
                            </Text>
                        </TouchableOpacity>

                        <Text
                            style={styles.heroSolde}
                        >
                            Solde disponible : {fmt(solde)} FCFA
                        </Text>
                    </View>
                ) : (
                    <View
                        style={styles.okCard}
                    >
                        <View
                            style={styles.okIcone}
                        >
                            <Ionicons
                                name="checkmark"
                                size={22}
                                color="white"
                            />
                        </View>
                        <View
                            style={{ flex: 1 }}
                        >
                            <Text
                                style={styles.okTitle}
                            >
                                Vous êtes à jour
                            </Text>
                            <Text
                                style={styles.okSub}
                            >
                                Aucun loyer en attente de paiement{logementActif ? ` pour ${logementActif.intitule_local || 'ce logement'}` : ''}.
                            </Text>
                        </View>
                    </View>
                )}

                {/* ===== PÉNALITÉS EN ATTENTE ===== */}
                {penalitesEnAttente.length > 0 && (
                    <View
                        style={styles.penalitesCard}
                    >
                        <View
                            style={styles.penalitesHeader}
                        >
                            <View
                                style={styles.penalitesIcone}
                            >
                                <Ionicons
                                    name="alert-circle"
                                    size={18}
                                    color="white"
                                />
                            </View>
                            <View
                                style={{ flex: 1 }}
                            >
                                <Text
                                    style={styles.penalitesTitle}
                                >
                                    Pénalités en attente
                                </Text>
                                <Text
                                    style={styles.penalitesSous}
                                >
                                    {penalitesEnAttente.length} pénalité{penalitesEnAttente.length > 1 ? 's' : ''} à régler
                                </Text>
                            </View>
                            <Text
                                style={styles.penalitesTotal}
                            >
                                {fmt(totalPenalitesEnAttente)} FCFA
                            </Text>
                        </View>

                        {penalitesEnAttente.map((p) => (
                            <View
                                key={String(p.penalite_id)}
                                style={styles.penaliteItem}
                            >
                                <View
                                    style={styles.penaliteItemRail}
                                />
                                <View
                                    style={{ flex: 1 }}
                                >
                                    <Text
                                        style={styles.penaliteItemTitre}
                                        numberOfLines={1}
                                    >
                                        {p.objet || `Pénalité ${p.periode || ''}`}
                                    </Text>
                                    <Text
                                        style={styles.penaliteItemSous}
                                    >
                                        {p.periode ? `${p.periode} • ` : ''}{p.date ? fmtDate(p.date) : 'En attente'}
                                    </Text>
                                    <Text
                                        style={styles.penaliteItemMontant}
                                    >
                                        {fmt(p.montant)} FCFA
                                    </Text>
                                </View>
                                <TouchableOpacity
                                    style={styles.penaliteItemBtn}
                                    onPress={() => openPayModalPenalite(p)}
                                    activeOpacity={0.85}
                                >
                                    <Text
                                        style={styles.penaliteItemBtnText}
                                    >
                                        Payer
                                    </Text>
                                </TouchableOpacity>
                            </View>
                        ))}

                        <View
                            style={styles.penalitesNoteBox}
                        >
                            <Ionicons
                                name="information-circle"
                                size={14}
                                color="#991B1B"
                            />
                            <Text
                                style={styles.penalitesNote}
                            >
                                Pénalité et charges obligatoires à chaque paiement.
                            </Text>
                        </View>
                    </View>
                )}

                {/* ===== CHARGES FIXES ===== */}
                {chargesLogement.length > 0 && (
                    <View
                        style={styles.chargesCard}
                    >
                        <View
                            style={styles.chargesHeader}
                        >
                            <View
                                style={styles.chargesIcone}
                            >
                                <Ionicons
                                    name="receipt"
                                    size={16}
                                    color={BLEU}
                                />
                            </View>
                            <Text
                                style={styles.chargesTitle}
                            >
                                Charges fixes
                            </Text>
                            <Text
                                style={styles.chargesTotal}
                            >
                                {fmt(totalCharges)} FCFA
                            </Text>
                        </View>
                        {chargesLogement.map((c) => (
                            <View
                                key={String(c.id)}
                                style={styles.chargeRow}
                            >
                                <View
                                    style={styles.chargePoint}
                                />
                                <View
                                    style={{ flex: 1 }}
                                >
                                    <Text
                                        style={styles.chargeTitre}
                                        numberOfLines={1}
                                    >
                                        {c.titre || 'Charge'}
                                    </Text>
                                    {c.description ? (
                                        <Text
                                            style={styles.chargeDesc}
                                            numberOfLines={1}
                                        >
                                            {c.description}
                                        </Text>
                                    ) : null}
                                </View>
                                <Text
                                    style={styles.chargeMontant}
                                >
                                    {fmt(c.montant)} FCFA
                                </Text>
                            </View>
                        ))}
                        <Text
                            style={styles.chargesNote}
                        >
                            Charges toujours incluses dans le paiement.
                        </Text>
                    </View>
                )}

                {/* ===== HISTORIQUE ===== */}
                <View
                    style={styles.histHeader}
                >
                    <View
                        style={styles.histBar}
                    />
                    <Text
                        style={styles.histTitle}
                    >
                        Historique des loyers
                    </Text>
                    {historique.length > NB_APERCU && (
                        <TouchableOpacity
                            style={styles.voirToutRow}
                            onPress={() => setShowAll(!showAll)}
                        >
                            <Text
                                style={styles.voirTout}
                            >
                                {showAll ? 'Réduire' : 'Voir tout'}
                            </Text>
                            <Ionicons
                                name={showAll ? 'chevron-up' : 'chevron-forward'}
                                size={13}
                                color={BLEU}
                            />
                        </TouchableOpacity>
                    )}
                </View>

                <View
                    style={styles.tabsRow}
                >
                    {[
                        { key: 'tous', label: 'Tous', count: counts.tous },
                        { key: 'attente', label: 'Attente', count: counts.attente, color: '#94A3B8' },
                        { key: 'retard', label: 'Retard', count: counts.retard, color: '#EF4444' },
                        { key: 'partiel', label: 'Partiel', count: counts.partiel, color: '#F59E0B' },
                        { key: 'paye', label: 'Soldés', count: counts.paye, color: '#22C55E' },
                    ].map(f => {
                        const active = filter === f.key;
                        const couleur = f.color || BLEU;
                        return (
                            <TouchableOpacity
                                key={f.key}
                                activeOpacity={0.85}
                                onPress={() => { setFilter(f.key); setShowAll(false); }}
                                style={[styles.tab, active && { backgroundColor: couleur, borderColor: couleur }]}
                            >
                                <Text
                                    style={[
                                        styles.tabCount,
                                        { color: active ? 'white' : couleur }
                                    ]}
                                >
                                    {f.count}
                                </Text>
                                <Text
                                    style={[
                                        styles.tabLabel,
                                        active && { color: 'white' }
                                    ]}
                                    numberOfLines={1}
                                >
                                    {f.label}
                                </Text>
                            </TouchableOpacity>
                        );
                    })}
                </View>
            </View>
        );
    };

    const renderItem = ({ item }) => {
        const st = getEtat(item.loyer_etat);
        const indexReel = loyersLogement.indexOf(item);
        const isPremierImpaye = indexReel === premierImpayeIndex;
        const isBloque = !st.paye && !isPremierImpaye;
        const expanded = expandedId === item.numero;
        const montantTotal = parseFloat(item.montant) || 0;
        const avance = parseFloat(item.avance) || 0;
        const pct = st.paye ? 100 : (montantTotal > 0 ? Math.min(100, Math.round((avance / montantTotal) * 100)) : 0);
        const penalite = penalitePour(item);
        const penaliteEnAttentePourCeLoyer = penalites.find((p) => String(p.loyer) === String(item.numero) && estPenaliteEnAttente(p));

        return (
            <View
                style={[
                    styles.row,
                    isBloque && styles.rowBloque
                ]}
            >
                <View
                    style={[
                        styles.rail,
                        { backgroundColor: isBloque ? '#E2E8F0' : st.bg }
                    ]}
                />
                <View
                    style={styles.rowContent}
                >
                    <TouchableOpacity
                        activeOpacity={0.8}
                        style={styles.rowMain}
                        onPress={() => setExpandedId(expanded ? null : item.numero)}
                    >
                        <View
                            style={{ flex: 1 }}
                        >
                            <View
                                style={styles.rowTop}
                            >
                                {isBloque && (
                                    <Ionicons
                                        name="lock-closed"
                                        size={12}
                                        color="#94A3B8"
                                    />
                                )}
                                <Text
                                    style={[
                                        styles.rowMois,
                                        isBloque && { color: '#94A3B8' }
                                    ]}
                                >
                                    {capitaliser(item.mois)} {item.annee}
                                </Text>
                            </View>
                            <Text
                                style={styles.rowDate}
                            >
                                {st.paye ? 'Réglé • ' : 'Échéance : '}{fmtDate(item.date_echeance)}
                            </Text>
                            {penalite > 0 && (
                                <View
                                    style={styles.rowPenaliteBox}
                                >
                                    <Ionicons
                                        name="alert-circle"
                                        size={11}
                                        color={ROUGE}
                                    />
                                    <Text
                                        style={styles.rowPenalite}
                                    >
                                        Pénalité : {fmt(penalite)} FCFA
                                    </Text>
                                </View>
                            )}
                        </View>
                        <View
                            style={{ alignItems: 'flex-end', gap: 5 }}
                        >
                            <Text
                                style={[
                                    styles.rowAmount,
                                    isBloque && { color: '#94A3B8' }
                                ]}
                            >
                                {fmt(item.montant)} FCFA
                            </Text>
                            <View
                                style={[
                                    styles.badgeSm,
                                    { backgroundColor: st.light }
                                ]}
                            >
                                <Text
                                    style={[
                                        styles.badgeSmText,
                                        { color: st.bg }
                                    ]}
                                >
                                    {st.label}
                                </Text>
                            </View>
                        </View>
                        <Ionicons
                            name={expanded ? 'chevron-down' : 'chevron-forward'}
                            size={16}
                            color="#94A3B8"
                        />
                    </TouchableOpacity>

                    {expanded && (
                        <View
                            style={styles.rowDetail}
                        >
                            <View
                                style={styles.progressRow}
                            >
                                <View
                                    style={styles.progressTrack}
                                >
                                    <View
                                        style={[
                                            styles.progressFill,
                                            { width: `${pct}%`, backgroundColor: st.bg }
                                        ]}
                                    />
                                </View>
                                <Text
                                    style={styles.progressText}
                                >
                                    {pct}%
                                </Text>
                            </View>

                            <View
                                style={styles.detailsBox}
                            >
                                <View
                                    style={styles.detailCol}
                                >
                                    <Text
                                        style={styles.label}
                                    >
                                        Montant
                                    </Text>
                                    <Text
                                        style={styles.value}
                                    >
                                        {fmt(item.montant)}
                                    </Text>
                                </View>
                                <View
                                    style={styles.detailSep}
                                />
                                <View
                                    style={styles.detailCol}
                                >
                                    <Text
                                        style={styles.label}
                                    >
                                        Avance
                                    </Text>
                                    <Text
                                        style={[
                                            styles.value,
                                            { color: '#22C55E' }
                                        ]}
                                    >
                                        {fmt(item.avance)}
                                    </Text>
                                </View>
                                <View
                                    style={styles.detailSep}
                                />
                                <View
                                    style={styles.detailCol}
                                >
                                    <Text
                                        style={styles.label}
                                    >
                                        Reste
                                    </Text>
                                    <Text
                                        style={[
                                            styles.value,
                                            { color: st.paye ? '#22C55E' : st.bg }
                                        ]}
                                    >
                                        {fmt(resteLoyer(item))}
                                    </Text>
                                </View>
                            </View>

                            {penalite > 0 && (
                                <View
                                    style={styles.detailPenalite}
                                >
                                    <Ionicons
                                        name="alert-circle"
                                        size={15}
                                        color={ROUGE}
                                    />
                                    <Text
                                        style={styles.detailPenaliteLabel}
                                    >
                                        Pénalité En attente (10% du reste)
                                    </Text>
                                    <Text
                                        style={styles.detailPenaliteValue}
                                    >
                                        {fmt(penalite)} FCFA
                                    </Text>
                                </View>
                            )}

                            {st.paye ? (
                                <View>
                                    <View
                                        style={styles.payedBox}
                                    >
                                        <Ionicons
                                            name="checkmark-done"
                                            size={14}
                                            color="#16A34A"
                                        />
                                        <Text
                                            style={styles.payedText}
                                        >
                                            Loyer soldé
                                        </Text>
                                    </View>
                                    {penaliteEnAttentePourCeLoyer && (
                                        <TouchableOpacity
                                            activeOpacity={0.85}
                                            style={styles.payBtnRouge}
                                            onPress={() => openPayModalPenalite(penaliteEnAttentePourCeLoyer)}
                                        >
                                            <Ionicons
                                                name="wallet"
                                                size={15}
                                                color="white"
                                            />
                                            <Text
                                                style={styles.payBtnText}
                                            >
                                                Payer la pénalité {fmt(penalite)} FCFA
                                            </Text>
                                        </TouchableOpacity>
                                    )}
                                </View>
                            ) : isPremierImpaye ? (
                                <TouchableOpacity
                                    activeOpacity={0.85}
                                    style={styles.payBtn}
                                    onPress={() => openPayModal(item)}
                                >
                                    <Ionicons
                                        name="wallet"
                                        size={15}
                                        color="white"
                                    />
                                    <Text
                                        style={styles.payBtnText}
                                    >
                                        Payer {fmt(resteLoyer(item) + penalite + chargesLogement.reduce((s, c) => s + toNum(c.montant), 0))} FCFA
                                    </Text>
                                </TouchableOpacity>
                            ) : (
                                <View
                                    style={styles.blockedBox}
                                >
                                    <Ionicons
                                        name="information-circle"
                                        size={14}
                                        color="#94A3B8"
                                    />
                                    <Text
                                        style={styles.blockedText}
                                    >
                                        Payez d'abord {loyersLogement[premierImpayeIndex]?.mois} {loyersLogement[premierImpayeIndex]?.annee}
                                    </Text>
                                </View>
                            )}
                        </View>
                    )}
                </View>
            </View>
        );
    };

    if (loading) {
        return (
            <View
                style={styles.loading}
            >
                <ActivityIndicator
                    size="large"
                    color={BLEU}
                />
            </View>
        );
    }

    return (
        <View
            style={styles.container}
        >
            <FlatList
                data={affiches}
                keyExtractor={(item) => String(item.numero)}
                renderItem={renderItem}
                ListHeaderComponent={renderListHeader()}
                ListEmptyComponent={<Text style={styles.empty}>Aucun loyer dans cette catégorie.</Text>}
                contentContainerStyle={{
                    paddingHorizontal: 16,
                    paddingTop: 12,
                    paddingBottom: 20
                }}
                showsVerticalScrollIndicator={false}
                refreshControl={
                    <RefreshControl
                        refreshing={refreshing}
                        onRefresh={onRefresh}
                        colors={[BLEU]}
                    />
                }
            />

            {/* ===== FENÊTRE DE PAIEMENT ===== */}
            <Modal
                visible={showPayModal}
                transparent
                animationType="slide"
                onRequestClose={() => setShowPayModal(false)}
            >
                <View
                    style={styles.modalOverlay}
                >
                    <Pressable
                        style={styles.backdrop}
                        onPress={() => setShowPayModal(false)}
                    />
                    <View
                        style={styles.modalContent}
                    >
                        <View
                            style={styles.handle}
                        />
                        <View
                            style={styles.modalHeader}
                        >
                            <Text
                                style={styles.modalTitle}
                            >
                                {penaliteSeuleId ? 'Payer la pénalité' : 'Payer le loyer'}
                            </Text>
                            <TouchableOpacity
                                onPress={() => setShowPayModal(false)}
                                style={styles.closeBtn}
                            >
                                <Ionicons
                                    name="close"
                                    size={18}
                                    color="#64748B"
                                />
                            </TouchableOpacity>
                        </View>

                        {selectedLoyer && (
                            <ScrollView
                                showsVerticalScrollIndicator={false}
                                keyboardShouldPersistTaps="handled"
                            >
                                <View
                                    style={styles.modalInfo}
                                >
                                    <View
                                        style={{ flex: 1 }}
                                    >
                                        <Text
                                            style={styles.modalMois}
                                        >
                                            {capitaliser(selectedLoyer.mois)} {selectedLoyer.annee}
                                        </Text>
                                        <Text
                                            style={styles.modalLocal}
                                            numberOfLines={1}
                                        >
                                            {selectedLoyer.local_intitule || logementActif?.intitule_local || ''}
                                        </Text>
                                        <Text
                                            style={styles.modalReste}
                                        >
                                            {penaliteSeuleId ? 'Loyer déjà soldé' : `Reste loyer : ${fmt(resteSelection)} FCFA`}
                                        </Text>
                                    </View>
                                    <View
                                        style={styles.modalSoldeBox}
                                    >
                                        <Text
                                            style={styles.modalSoldeLabel}
                                        >
                                            Solde
                                        </Text>
                                        <Text
                                            style={styles.modalSolde}
                                        >
                                            {solde.toLocaleString()} F
                                        </Text>
                                    </View>
                                </View>

                                {/* ✅ PÉNALITÉ : VUE NON CLIQUABLE, TOUJOURS COCHÉE */}
                                {penaliteSelection > 0 && (
                                    <View
                                        style={styles.checkRowLocked}
                                    >
                                        <Ionicons
                                            name="checkbox"
                                            size={22}
                                            color={ROUGE}
                                        />
                                        <View
                                            style={{ flex: 1 }}
                                        >
                                            <Text
                                                style={styles.checkTitre}
                                            >
                                                Pénalité 10% du reste
                                            </Text>
                                            <Text
                                                style={styles.checkSous}
                                            >
                                                {penaliteSeuleId ? 'Pénalité En attente — déjà enregistrée' : `Loyer ${selectedLoyer.loyer_etat} — échéance ${fmtDate(selectedLoyer.date_echeance)}`}
                                            </Text>
                                            <Text
                                                style={styles.checkObligatoire}
                                            >
                                                🔒 Obligatoire — impossible de décocher
                                            </Text>
                                        </View>
                                        <Text
                                            style={styles.checkMontant}
                                        >
                                            {fmt(penaliteSelection)} FCFA
                                        </Text>
                                    </View>
                                )}

                                {/* ✅ CHARGES : VUES NON CLIQUABLES, TOUJOURS COCHÉES */}
                                {chargesLogement.length > 0 && !penaliteSeuleId && (
                                    <View
                                        style={styles.checkGroupe}
                                    >
                                        <Text
                                            style={styles.checkGroupeTitre}
                                        >
                                            Charges fixes — obligatoires
                                        </Text>
                                        {chargesLogement.map((c) => {
                                            return (
                                                <View
                                                    key={String(c.id)}
                                                    style={styles.checkRowLocked}
                                                >
                                                    <Ionicons
                                                        name="checkbox"
                                                        size={22}
                                                        color={BLEU}
                                                    />
                                                    <View
                                                        style={{ flex: 1 }}
                                                    >
                                                        <Text
                                                            style={styles.checkTitre}
                                                        >
                                                            {c.titre || 'Charge'}
                                                        </Text>
                                                        {c.description ? (
                                                            <Text
                                                                style={styles.checkSous}
                                                                numberOfLines={1}
                                                            >
                                                                {c.description}
                                                            </Text>
                                                        ) : null}
                                                        <Text
                                                            style={styles.checkObligatoire}
                                                        >
                                                            🔒 Obligatoire — impossible de décocher
                                                        </Text>
                                                    </View>
                                                    <Text
                                                        style={styles.checkMontant}
                                                    >
                                                        {fmt(c.montant)} FCFA
                                                    </Text>
                                                </View>
                                            );
                                        })}
                                    </View>
                                )}

                                <Text
                                    style={styles.labelInput}
                                >
                                    Montant à payer (FCFA)
                                </Text>
                                <View
                                    style={styles.inputBox}
                                >
                                    <TextInput
                                        value={montant}
                                        onChangeText={setMontant}
                                        keyboardType="numeric"
                                        style={styles.input}
                                        placeholder="Ex: 50000"
                                        placeholderTextColor="#94A3B8"
                                    />
                                    <Text
                                        style={styles.devise}
                                    >
                                        FCFA
                                    </Text>
                                </View>

                                {/* ✅ RAPPEL DU MINIMUM OBLIGATOIRE */}
                                <View
                                    style={styles.minBox}
                                >
                                    <Ionicons
                                        name="lock-closed"
                                        size={14}
                                        color="#991B1B"
                                    />
                                    <Text
                                        style={styles.minText}
                                    >
                                        Minimum obligatoire : {fmt(totalObligatoire)} FCFA (pénalité + charges). Vous pouvez payer une partie du loyer, mais pas moins que ce minimum.
                                    </Text>
                                </View>

                                {/* Répartition du montant saisi */}
                                <View
                                    style={styles.recapBox}
                                >
                                    {!penaliteSeuleId && (
                                        <View
                                            style={styles.recapRow}
                                        >
                                            <Text
                                                style={styles.recapLabel}
                                            >
                                                Loyer
                                            </Text>
                                            <Text
                                                style={styles.recapValue}
                                            >
                                                {fmt(montantLoyerCalcule)} FCFA
                                            </Text>
                                        </View>
                                    )}
                                    {penaliteAPayer > 0 && (
                                        <View
                                            style={styles.recapRow}
                                        >
                                            <Text
                                                style={styles.recapLabel}
                                            >
                                                Pénalité
                                            </Text>
                                            <Text
                                                style={styles.recapValue}
                                            >
                                                {fmt(penaliteAPayer)} FCFA
                                            </Text>
                                        </View>
                                    )}
                                    {!penaliteSeuleId && totalCharges > 0 && (
                                        <View
                                            style={styles.recapRow}
                                        >
                                            <Text
                                                style={styles.recapLabel}
                                            >
                                                Charges
                                            </Text>
                                            <Text
                                                style={styles.recapValue}
                                            >
                                                {fmt(totalCharges)} FCFA
                                            </Text>
                                        </View>
                                    )}
                                    <View
                                        style={styles.recapSep}
                                    />
                                    <View
                                        style={styles.recapRow}
                                    >
                                        <Text
                                            style={styles.recapTotalLabel}
                                        >
                                            Vous payez
                                        </Text>
                                        <Text
                                            style={styles.recapTotalValue}
                                        >
                                            {fmt(montantSaisi)} FCFA
                                        </Text>
                                    </View>
                                    <Text
                                        style={styles.recapNote}
                                    >
                                        Total complet : {fmt(totalModal)} FCFA
                                    </Text>
                                </View>

                                <TouchableOpacity
                                    style={[
                                        styles.btnValider,
                                        paying && { opacity: 0.6 }
                                    ]}
                                    onPress={handleValiderPaiement}
                                    disabled={paying}
                                >
                                    {paying ? (
                                        <ActivityIndicator
                                            color="white"
                                        />
                                    ) : (
                                        <>
                                            <Ionicons
                                                name="checkmark-circle"
                                                size={18}
                                                color="white"
                                            />
                                            <Text
                                                style={styles.btnValiderText}
                                            >
                                                Valider le paiement
                                            </Text>
                                        </>
                                    )}
                                </TouchableOpacity>

                                {parseFloat(montant.replace(/\D/g, "")) > solde && (
                                    <View
                                        style={styles.alertSolde}
                                    >
                                        <Ionicons
                                            name="warning"
                                            size={14}
                                            color={ROUGE}
                                        />
                                        <Text
                                            style={styles.alertText}
                                        >
                                            Solde insuffisant, rechargez votre compte
                                        </Text>
                                    </View>
                                )}
                            </ScrollView>
                        )}
                    </View>
                </View>
            </Modal>
        </View>
    );
}

const styles = StyleSheet.create({

    container: {
        flex: 1,
        backgroundColor: '#F4F7FB'
    },

    loading: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: '#F4F7FB'
    },

    empty: {
        textAlign: 'center',
        color: '#94A3B8',
        fontSize: 12,
        marginTop: 20
    },

    /* Sélecteur de logement */
    selecteurWrap: {
        backgroundColor: 'white',
        borderRadius: 18,
        paddingVertical: 12,
        paddingHorizontal: 2,
        marginBottom: 14,
        borderWidth: 1,
        borderColor: '#E8EDF5'
    },

    selecteurLabel: {
        fontSize: 10,
        fontWeight: '800',
        color: '#94A3B8',
        textTransform: 'uppercase',
        letterSpacing: 0.5,
        paddingHorizontal: 14,
        marginBottom: 8
    },

    selecteurList: {
        paddingHorizontal: 12,
        gap: 8
    },

    chipLogement: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        backgroundColor: BLEU_CLAIR,
        borderWidth: 1,
        borderColor: '#BFDBFE',
        borderRadius: 14,
        paddingHorizontal: 12,
        paddingVertical: 8,
        maxWidth: 220
    },

    chipLogementActif: {
        backgroundColor: BLEU,
        borderColor: BLEU
    },

    chipLogementText: {
        fontSize: 12,
        fontWeight: '800',
        color: '#0F172A'
    },

    chipLogementTextActif: {
        color: 'white'
    },

    chipLogementSub: {
        fontSize: 10,
        color: '#64748B',
        fontWeight: '600'
    },

    chipLogementSubActif: {
        color: 'rgba(255,255,255,0.85)'
    },

    /* Carte du prochain loyer */
    hero: {
        backgroundColor: BLEU,
        borderRadius: 24,
        padding: 18,
        overflow: 'hidden',
        elevation: 5,
        shadowColor: BLEU,
        shadowOffset: {
            width: 0,
            height: 8
        },
        shadowOpacity: 0.28,
        shadowRadius: 14
    },

    cercleGrand: {
        position: 'absolute',
        right: -40,
        top: -60,
        width: 160,
        height: 160,
        borderRadius: 80,
        backgroundColor: BLEU_FONCE,
        opacity: 0.55
    },

    cercleMoyen: {
        position: 'absolute',
        right: 70,
        bottom: -60,
        width: 110,
        height: 110,
        borderRadius: 55,
        backgroundColor: 'rgba(255,255,255,0.08)'
    },

    heroTop: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 10
    },

    heroLabel: {
        fontSize: 13,
        fontWeight: '700',
        color: 'rgba(255,255,255,0.85)'
    },

    heroMontant: {
        fontSize: 32,
        fontWeight: '900',
        color: 'white',
        marginTop: 2
    },

    heroDevise: {
        fontSize: 15,
        fontWeight: '700',
        color: 'rgba(255,255,255,0.85)'
    },

    heroBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: 'white',
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 20
    },

    heroBadgeText: {
        fontSize: 10.5,
        fontWeight: '800'
    },

    heroLigne: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        marginTop: 8
    },

    heroLigneText: {
        flex: 1,
        fontSize: 12,
        color: 'rgba(255,255,255,0.9)',
        fontWeight: '600'
    },

    heroProgressWrap: {
        marginTop: 12
    },

    heroProgressTrack: {
        height: 6,
        borderRadius: 3,
        backgroundColor: 'rgba(255,255,255,0.25)',
        overflow: 'hidden'
    },

    heroProgressFill: {
        height: 6,
        borderRadius: 3,
        backgroundColor: '#86EFAC'
    },

    heroProgressText: {
        fontSize: 10.5,
        color: 'rgba(255,255,255,0.85)',
        marginTop: 5,
        fontWeight: '600'
    },

    heroDetail: {
        backgroundColor: 'rgba(255,255,255,0.14)',
        borderRadius: 16,
        padding: 12,
        marginTop: 14,
        gap: 7
    },

    heroDetailRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center'
    },

    heroDetailLabel: {
        fontSize: 12,
        color: 'rgba(255,255,255,0.8)',
        fontWeight: '600'
    },

    heroDetailValue: {
        fontSize: 12,
        color: 'white',
        fontWeight: '800'
    },

    heroDetailSep: {
        height: 1,
        backgroundColor: 'rgba(255,255,255,0.25)',
        marginVertical: 2
    },

    heroTotalLabel: {
        fontSize: 13,
        color: 'white',
        fontWeight: '800'
    },

    heroTotalValue: {
        fontSize: 16,
        color: 'white',
        fontWeight: '900'
    },

    heroBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        backgroundColor: 'white',
        height: 46,
        borderRadius: 14,
        marginTop: 14
    },

    heroBtnText: {
        color: BLEU,
        fontWeight: '900',
        fontSize: 14
    },

    heroSolde: {
        fontSize: 11,
        color: 'rgba(255,255,255,0.8)',
        textAlign: 'center',
        marginTop: 10,
        fontWeight: '600'
    },

    /* À jour */
    okCard: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        backgroundColor: '#F0FDF4',
        borderRadius: 18,
        padding: 14,
        borderWidth: 1,
        borderColor: '#BBF7D0'
    },

    okIcone: {
        width: 42,
        height: 42,
        borderRadius: 21,
        backgroundColor: '#22C55E',
        alignItems: 'center',
        justifyContent: 'center'
    },

    okTitle: {
        fontSize: 15,
        fontWeight: '800',
        color: '#166534'
    },

    okSub: {
        fontSize: 11.5,
        color: '#16A34A',
        marginTop: 2
    },

    /* Pénalités */
    penalitesCard: {
        backgroundColor: ROUGE_CLAIR,
        borderRadius: 20,
        padding: 14,
        marginTop: 14,
        borderWidth: 1,
        borderColor: '#FECACA'
    },

    penalitesHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        marginBottom: 6
    },

    penalitesIcone: {
        width: 36,
        height: 36,
        borderRadius: 12,
        backgroundColor: ROUGE,
        alignItems: 'center',
        justifyContent: 'center'
    },

    penalitesTitle: {
        fontSize: 13.5,
        fontWeight: '800',
        color: '#991B1B'
    },

    penalitesSous: {
        fontSize: 11,
        color: '#B91C1C',
        marginTop: 1
    },

    penalitesTotal: {
        fontSize: 14,
        fontWeight: '900',
        color: ROUGE
    },

    penaliteItem: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        backgroundColor: 'white',
        borderRadius: 14,
        paddingRight: 10,
        paddingVertical: 10,
        marginTop: 8,
        overflow: 'hidden'
    },

    penaliteItemRail: {
        width: 4,
        alignSelf: 'stretch',
        backgroundColor: ROUGE,
        marginRight: 2
    },

    penaliteItemTitre: {
        fontSize: 12.5,
        fontWeight: '700',
        color: '#0F172A'
    },

    penaliteItemSous: {
        fontSize: 10.5,
        color: '#64748B',
        marginTop: 2
    },

    penaliteItemMontant: {
        fontSize: 14,
        fontWeight: '900',
        color: ROUGE,
        marginTop: 4
    },

    penaliteItemBtn: {
        backgroundColor: ROUGE,
        borderRadius: 10,
        paddingHorizontal: 14,
        paddingVertical: 9
    },

    penaliteItemBtnText: {
        color: 'white',
        fontSize: 12,
        fontWeight: '800'
    },

    penalitesNoteBox: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        marginTop: 10
    },

    penalitesNote: {
        flex: 1,
        fontSize: 10.5,
        color: '#991B1B'
    },

    /* Charges */
    chargesCard: {
        backgroundColor: 'white',
        borderRadius: 20,
        padding: 14,
        marginTop: 14,
        borderWidth: 1,
        borderColor: '#E8EDF5'
    },

    chargesHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        marginBottom: 6
    },

    chargesIcone: {
        width: 32,
        height: 32,
        borderRadius: 10,
        backgroundColor: BLEU_CLAIR,
        alignItems: 'center',
        justifyContent: 'center'
    },

    chargesTitle: {
        fontSize: 13.5,
        fontWeight: '800',
        color: '#0F172A',
        flex: 1
    },

    chargesTotal: {
        fontSize: 13.5,
        fontWeight: '900',
        color: BLEU
    },

    chargeRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingVertical: 9,
        borderTopWidth: 1,
        borderTopColor: '#F1F5F9'
    },

    chargePoint: {
        width: 7,
        height: 7,
        borderRadius: 4,
        backgroundColor: BLEU
    },

    chargeTitre: {
        fontSize: 12.5,
        fontWeight: '700',
        color: '#0F172A'
    },

    chargeDesc: {
        fontSize: 10.5,
        color: '#64748B',
        marginTop: 1
    },

    chargeMontant: {
        fontSize: 12.5,
        fontWeight: '800',
        color: '#0F172A'
    },

    chargesNote: {
        fontSize: 10.5,
        color: '#94A3B8',
        marginTop: 6
    },

    /* Historique */
    histHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        marginTop: 22,
        marginBottom: 10
    },

    histBar: {
        width: 4,
        height: 16,
        borderRadius: 2,
        backgroundColor: BLEU
    },

    histTitle: {
        flex: 1,
        fontSize: 15,
        fontWeight: '900',
        color: '#0F172A'
    },

    voirToutRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 2
    },

    voirTout: {
        fontSize: 12,
        fontWeight: '700',
        color: BLEU
    },

    tabsRow: {
        flexDirection: 'row',
        gap: 6,
        marginBottom: 12
    },

    tab: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 9,
        borderRadius: 14,
        backgroundColor: 'white',
        borderWidth: 1,
        borderColor: '#E2E8F0'
    },

    tabCount: {
        fontSize: 16,
        fontWeight: '900'
    },

    tabLabel: {
        fontSize: 10,
        fontWeight: '700',
        color: '#64748B',
        marginTop: 1
    },

    /* Lignes de loyer */
    row: {
        flexDirection: 'row',
        backgroundColor: 'white',
        borderRadius: 16,
        marginBottom: 10,
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: '#EAF0F7',
        elevation: 1
    },

    rowBloque: {
        backgroundColor: '#FAFBFD'
    },

    rail: {
        width: 5
    },

    rowContent: {
        flex: 1
    },

    rowMain: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        padding: 13
    },

    rowTop: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5
    },

    rowMois: {
        fontSize: 14,
        fontWeight: '800',
        color: '#0F172A'
    },

    rowDate: {
        fontSize: 11,
        color: '#94A3B8',
        marginTop: 3
    },

    rowPenaliteBox: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: ROUGE_CLAIR,
        alignSelf: 'flex-start',
        borderRadius: 8,
        paddingHorizontal: 7,
        paddingVertical: 3,
        marginTop: 6
    },

    rowPenalite: {
        fontSize: 10.5,
        color: ROUGE,
        fontWeight: '800'
    },

    rowAmount: {
        fontSize: 13.5,
        fontWeight: '900',
        color: '#0F172A'
    },

    badgeSm: {
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 8
    },

    badgeSmText: {
        fontSize: 9.5,
        fontWeight: '800'
    },

    rowDetail: {
        paddingHorizontal: 13,
        paddingBottom: 13
    },

    progressRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        marginTop: 2
    },

    progressTrack: {
        flex: 1,
        height: 6,
        borderRadius: 3,
        backgroundColor: '#F1F5F9',
        overflow: 'hidden'
    },

    progressFill: {
        height: 6,
        borderRadius: 3
    },

    progressText: {
        fontSize: 10,
        fontWeight: '800',
        color: '#64748B'
    },

    detailsBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#F8FAFC',
        borderRadius: 12,
        paddingVertical: 9,
        marginTop: 10
    },

    detailCol: {
        flex: 1,
        alignItems: 'center'
    },

    detailSep: {
        width: 1,
        height: 24,
        backgroundColor: '#E2E8F0'
    },

    label: {
        fontSize: 9.5,
        color: '#94A3B8',
        fontWeight: '700',
        textTransform: 'uppercase'
    },

    value: {
        fontSize: 13,
        fontWeight: '800',
        color: '#0F172A',
        marginTop: 2
    },

    detailPenalite: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: ROUGE_CLAIR,
        borderRadius: 10,
        paddingHorizontal: 10,
        paddingVertical: 9,
        marginTop: 10
    },

    detailPenaliteLabel: {
        flex: 1,
        fontSize: 11.5,
        fontWeight: '700',
        color: ROUGE
    },

    detailPenaliteValue: {
        fontSize: 12,
        fontWeight: '900',
        color: ROUGE
    },

    payBtn: {
        flexDirection: 'row',
        height: 42,
        borderRadius: 12,
        backgroundColor: BLEU,
        justifyContent: 'center',
        alignItems: 'center',
        gap: 6,
        marginTop: 10
    },

    payBtnRouge: {
        flexDirection: 'row',
        height: 42,
        borderRadius: 12,
        backgroundColor: ROUGE,
        justifyContent: 'center',
        alignItems: 'center',
        gap: 6,
        marginTop: 10
    },

    payBtnText: {
        color: 'white',
        fontWeight: '800',
        fontSize: 12.5
    },

    payedBox: {
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        gap: 5,
        backgroundColor: '#DCFCE7',
        height: 34,
        borderRadius: 10,
        marginTop: 10
    },

    payedText: {
        color: '#16A34A',
        fontWeight: '800',
        fontSize: 12
    },

    blockedBox: {
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        gap: 4,
        backgroundColor: '#F1F5F9',
        height: 34,
        borderRadius: 10,
        marginTop: 10
    },

    blockedText: {
        color: '#94A3B8',
        fontWeight: '600',
        fontSize: 10.5
    },

    /* Fenêtre de paiement */
    modalOverlay: {
        flex: 1,
        justifyContent: 'flex-end',
        backgroundColor: 'rgba(15,23,42,0.45)'
    },

    backdrop: {
        ...StyleSheet.absoluteFillObject
    },

    modalContent: {
        backgroundColor: 'white',
        borderTopLeftRadius: 26,
        borderTopRightRadius: 26,
        padding: 20,
        paddingBottom: 30,
        maxHeight: '90%'
    },

    handle: {
        width: 40,
        height: 4,
        backgroundColor: '#E2E8F0',
        borderRadius: 2,
        alignSelf: 'center',
        marginBottom: 16
    },

    modalHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center'
    },

    modalTitle: {
        fontSize: 18,
        fontWeight: '900',
        color: '#0F172A'
    },

    closeBtn: {
        width: 32,
        height: 32,
        borderRadius: 16,
        backgroundColor: '#F1F5F9',
        justifyContent: 'center',
        alignItems: 'center'
    },

    modalInfo: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        backgroundColor: BLEU_CLAIR,
        borderRadius: 16,
        padding: 14,
        marginTop: 14
    },

    modalMois: {
        fontSize: 15,
        fontWeight: '900',
        color: '#0F172A'
    },

    modalLocal: {
        fontSize: 11.5,
        color: '#64748B',
        marginTop: 2
    },

    modalReste: {
        fontSize: 12,
        color: '#EF4444',
        fontWeight: '800',
        marginTop: 5
    },

    modalSoldeBox: {
        alignItems: 'flex-end',
        backgroundColor: 'white',
        borderRadius: 12,
        paddingHorizontal: 10,
        paddingVertical: 7
    },

    modalSoldeLabel: {
        fontSize: 9.5,
        color: '#94A3B8',
        fontWeight: '700',
        textTransform: 'uppercase'
    },

    modalSolde: {
        fontSize: 13,
        color: '#16A34A',
        fontWeight: '900',
        marginTop: 1
    },

    checkRowLocked: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        backgroundColor: '#F8FAFC',
        borderRadius: 14,
        paddingHorizontal: 12,
        paddingVertical: 10,
        marginTop: 10,
        borderWidth: 1,
        borderColor: '#E2E8F0',
        opacity: 1
    },

    checkGroupe: {
        marginTop: 14
    },

    checkGroupeTitre: {
        fontSize: 12,
        fontWeight: '800',
        color: '#334155',
        marginBottom: 2
    },

    checkTitre: {
        fontSize: 13,
        fontWeight: '700',
        color: '#0F172A'
    },

    checkSous: {
        fontSize: 11,
        color: '#64748B',
        marginTop: 1
    },

    checkObligatoire: {
        fontSize: 10.5,
        color: '#991B1B',
        fontWeight: '700',
        marginTop: 2
    },

    checkMontant: {
        fontSize: 12.5,
        fontWeight: '900',
        color: '#0F172A'
    },

    labelInput: {
        fontSize: 12,
        fontWeight: '700',
        color: '#334155',
        marginTop: 18,
        marginBottom: 6
    },

    inputBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#F8FAFC',
        borderRadius: 14,
        borderWidth: 1.5,
        borderColor: '#DCE7FB',
        paddingHorizontal: 14,
        height: 58
    },

    input: {
        flex: 1,
        fontSize: 22,
        fontWeight: '900',
        color: '#0F172A'
    },

    devise: {
        fontSize: 12,
        fontWeight: '800',
        color: '#94A3B8'
    },

    minBox: {
        flexDirection: 'row',
        gap: 6,
        backgroundColor: ROUGE_CLAIR,
        padding: 10,
        borderRadius: 12,
        marginTop: 12,
        alignItems: 'flex-start',
        borderWidth: 1,
        borderColor: '#FECACA'
    },

    minText: {
        fontSize: 11,
        color: '#991B1B',
        fontWeight: '600',
        flex: 1,
        lineHeight: 15
    },

    recapBox: {
        backgroundColor: '#F8FAFC',
        borderRadius: 14,
        padding: 12,
        marginTop: 12,
        gap: 6
    },

    recapRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center'
    },

    recapLabel: {
        fontSize: 12,
        color: '#64748B',
        fontWeight: '600'
    },

    recapValue: {
        fontSize: 12,
        color: '#0F172A',
        fontWeight: '800'
    },

    recapSep: {
        height: 1,
        backgroundColor: '#E2E8F0',
        marginVertical: 2
    },

    recapTotalLabel: {
        fontSize: 13,
        color: '#0F172A',
        fontWeight: '800'
    },

    recapTotalValue: {
        fontSize: 16,
        color: BLEU,
        fontWeight: '900'
    },

    recapNote: {
        fontSize: 10.5,
        color: '#94A3B8',
        textAlign: 'right',
        marginTop: 2
    },

    btnValider: {
        backgroundColor: BLEU,
        height: 52,
        borderRadius: 14,
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        gap: 8,
        marginTop: 16
    },

    btnValiderText: {
        color: 'white',
        fontWeight: '800',
        fontSize: 14.5
    },

    alertSolde: {
        flexDirection: 'row',
        gap: 6,
        backgroundColor: ROUGE_CLAIR,
        padding: 10,
        borderRadius: 10,
        marginTop: 12,
        alignItems: 'center'
    },

    alertText: {
        fontSize: 11,
        color: ROUGE,
        fontWeight: '600'
    }

});