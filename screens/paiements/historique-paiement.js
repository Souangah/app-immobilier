import React, {
    useContext,
    useEffect,
    useState,
    useMemo
} from 'react';
import {
    View,
    Text,
    StyleSheet,
    SectionList,
    ScrollView,
    TouchableOpacity,
    ActivityIndicator,
    RefreshControl,
    TextInput,
    Linking,
    Alert,
    StatusBar
} from 'react-native';
import {
    GlobalContext
} from '../../config/globaluser';
import {
    Ionicons
} from '@expo/vector-icons';

/* [STRIPPED 66 bytes] */
/*  Constantes                                                         */
/* [STRIPPED 66 bytes] */

const BLEU = '#275edd';
const BLEU_FONCE = '#1b43a8';
const BLEU_CLAIR = '#EEF4FF';
const VERT = '#16A34A';
const VERT_CLAIR = '#DCFCE7';
const AMBRE = '#D97706';
const AMBRE_CLAIR = '#FFFBEB';
const ROUGE = '#DC2626';
const ROUGE_CLAIR = '#FEF2F2';
const ENCRE = '#0F172A';
const GRIS = '#64748B';
const GRIS_CLAIR = '#94A3B8';
const FOND = '#F4F7FB';

const API_BASE = 'https://sidneyespace.net/paiement';

const FILTRES = [
    { id: 'TOUS', label: 'Tous' },
    { id: 'PAYE', label: 'Payés' },
    { id: 'Partiel', label: 'Partiels' },
    { id: 'En attente', label: 'En attente' },
    { id: 'ECHEC', label: 'Échecs' },
];

/* [STRIPPED 66 bytes] */
/*  Outils                                                             */
/* [STRIPPED 66 bytes] */

// Un paiement est "payé" quand son état est Succes ou Payé
const estPaye = (etat) => etat === 'Succes' || etat === 'Payé';
const estPartiel = (etat) => etat === 'Partiel';
const estAttente = (etat) => etat === 'En attente';
const estEchec = (etat) => !estPaye(etat) && !estPartiel(etat) && !estAttente(etat);

const toNumber = (v) => parseFloat(String(v || '0').replace(/[^\d.-]/g, '')) || 0;

// 15000 -> "15 000" (même rendu sur Android et iOS)
const formatMontant = (v) => {
    const n = Math.round(toNumber(v));
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
};

// 2026-11-30 (ou avec heure) -> 30/11/2026
const formatDate = (s) => {
    const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : String(s || '');
};

const capitaliser = (s) => {
    const t = String(s || '');
    return t.charAt(0).toUpperCase() + t.slice(1);
};

const iconeMode = (mode) => {
    const m = String(mode || '').toLowerCase();
    if (m.includes('esp')) return 'cash-outline';
    if (m.includes('virement') || m.includes('banque') || m.includes('cheque') || m.includes('chèque')) return 'business-outline';
    if (m.includes('wave') || m.includes('orange') || m.includes('mtn') || m.includes('moov') || m.includes('mobile')) return 'phone-portrait-outline';
    return 'card-outline';
};

const styleEtat = (etat) => {
    if (estPaye(etat)) return { bg: VERT_CLAIR, color: VERT, icon: 'checkmark-circle', label: 'Payé' };
    if (estPartiel(etat)) return { bg: AMBRE_CLAIR, color: AMBRE, icon: 'hourglass', label: 'Partiel' };
    if (estAttente(etat)) return { bg: BLEU_CLAIR, color: BLEU, icon: 'time', label: 'En attente' };
    return { bg: ROUGE_CLAIR, color: ROUGE, icon: 'close-circle', label: etat || 'Échec' };
};

const correspondFiltre = (p, filtre) => {
    if (filtre === 'TOUS') return true;
    if (filtre === 'PAYE') return estPaye(p.etat);
    if (filtre === 'ECHEC') return estEchec(p.etat);
    return p.etat === filtre;
};

// Libellé complet pour l'en-tête de groupe : intitulé + contrat
const libelleLogement = (l) => {
    const local = l?.intitule_local || l?.local_code || '';
    if (local && l?.contrat) return `${local} • Contrat ${l.contrat}`;
    if (local) return local;
    if (l?.contrat) return `Contrat ${l.contrat}`;
    return 'Autres paiements';
};

// ✅ Libellé pour le BOUTON de filtre : intitulé du local UNIQUEMENT
const libelleLocal = (l) => {
    return l?.intitule_local || l?.local_code || `Contrat ${l?.contrat || ''}`;
};

/* [STRIPPED 66 bytes] */
/*  Écran                                                              */
/* [STRIPPED 66 bytes] */

export default function HistoriquePaiement({ navigation }) {

    const { user } = useContext(GlobalContext);

    const [data, setData] = useState([]);
    const [logements, setLogements] = useState([]);
    const [filter, setFilter] = useState('TOUS');
    const [contratFiltre, setContratFiltre] = useState('TOUS');
    const [search, setSearch] = useState('');
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [erreur, setErreur] = useState(null);
    const [recuEnCours, setRecuEnCours] = useState(null); // id_paiement du reçu en cours d'ouverture

    /* ----------------------------- Chargement ----------------------------- */

    const fetchHistorique = async () => {
        if (!user?.matricule) {
            setLoading(false);
            setRefreshing(false);
            return;
        }
        try {
            const res = await fetch(`${API_BASE}/historique-paiement.php?matricule=${encodeURIComponent(user.matricule)}`);
            const json = await res.json();
            if (json.success) {
                setErreur(null);
                setData(json.paiements || []);
                setLogements(json.logements || []);
            } else {
                setErreur(json.message || "Impossible de charger l'historique");
            }
        } catch (e) {
            console.log(e);
            setErreur('Connexion impossible. Vérifiez votre réseau et réessayez.');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    };

    useEffect(() => { fetchHistorique(); }, []);

    /* ------------------------------- Données ------------------------------- */

    const plusieursLogements = logements.length > 1;

    // Paiements du logement choisi (sans filtre d'état ni recherche) : sert aux statistiques
    const base = useMemo(
        () => (contratFiltre === 'TOUS' ? data : data.filter((d) => String(d.contrat || '') === contratFiltre)),
        [data, contratFiltre]
    );

    // FILTRE + RECHERCHE
    const filtered = useMemo(() => {
        let list = base.filter((d) => correspondFiltre(d, filter));
        if (search.trim()) {
            const q = search.toLowerCase();
            list = list.filter((d) =>
                (String(d.mois || '') + ' ' + String(d.annee || '')).toLowerCase().includes(q) ||
                String(d.id_paiement || '').toLowerCase().includes(q) ||
                String(d.id_loyer || '').toLowerCase().includes(q) ||
                String(d.montant || '').includes(q) ||
                String(d.mode_reglement || '').toLowerCase().includes(q)
            );
        }
        return list;
    }, [base, filter, search]);

    // Sections : un groupe par contrat quand le locataire en a plusieurs et que "Tous" est choisi
    const sections = useMemo(() => {
        if (!(plusieursLogements && contratFiltre === 'TOUS')) {
            return filtered.length ? [{ key: 'unique', titre: null, sous: null, total: 0, data: filtered }] : [];
        }
        const map = new Map();
        filtered.forEach((p) => {
            const cle = String(p.contrat || '');
            if (!map.has(cle)) {
                const log = logements.find((l) => String(l.contrat || '') === cle) || { contrat: cle };
                map.set(cle, { key: cle || 'sans-contrat', titre: libelleLogement(log), data: [], total: 0 });
            }
            const g = map.get(cle);
            g.data.push(p);
            if (estPaye(p.etat)) g.total += toNumber(p.montant);
        });
        return Array.from(map.values());
    }, [filtered, plusieursLogements, contratFiltre, logements]);

    const totalPaye = base.filter((d) => estPaye(d.etat)).reduce((s, i) => s + toNumber(i.montant), 0);
    const nbQuittances = base.filter((d) => estPaye(d.etat)).length;
    const nbPartiels = base.filter((d) => estPartiel(d.etat)).length;

    /* -------------------------------- Actions -------------------------------- */

    // Ouvre le reçu PDF (même modèle que le web, avec QR code)
    // recu.php vérifie que le loyer appartient bien au matricule
    const downloadRecu = async (item) => {
        if (!user?.matricule) return;
        setRecuEnCours(item.id_paiement);
        try {
            const url =
                `${API_BASE}/recu.php`
                + `?loyer=${encodeURIComponent(item.id_loyer)}`
                + `&numero=${encodeURIComponent(item.id_paiement)}`
                + `&matricule=${encodeURIComponent(user.matricule)}`;
            await Linking.openURL(url);
        } catch (e) {
            Alert.alert('Erreur', "Impossible d'ouvrir la quittance. Réessayez.");
        } finally {
            setRecuEnCours(null);
        }
    };

    /* --------------------------------- Rendu --------------------------------- */

    const renderItem = ({ item }) => {
        const st = styleEtat(item.etat);
        const enCours = recuEnCours === item.id_paiement;
        return (
            <View
                style={styles.card}
            >
                <View
                    style={[
                        styles.rail,
                        { backgroundColor: st.color }
                    ]}
                />
                <View
                    style={styles.cardBody}
                >

                    {/* Mois + état */}
                    <View
                        style={styles.cardHeader}
                    >
                        <View
                            style={{ flex: 1 }}
                        >
                            <Text
                                style={styles.mois}
                            >
                                {capitaliser(item.mois)} {item.annee}
                            </Text>
                            <Text
                                style={styles.sousTitre}
                            >
                                Payé le {formatDate(item.date_paiement)}
                            </Text>
                        </View>
                        <View
                            style={[
                                styles.badge,
                                { backgroundColor: st.bg }
                            ]}
                        >
                            <Ionicons
                                name={st.icon}
                                size={12}
                                color={st.color}
                            />
                            <Text
                                style={[
                                    styles.badgeText,
                                    { color: st.color }
                                ]}
                            >
                                {st.label}
                            </Text>
                        </View>
                    </View>

                    {/* Montant */}
                    <View
                        style={styles.montantRow}
                    >
                        <Text
                            style={styles.montant}
                        >
                            {formatMontant(item.montant)}
                        </Text>
                        <Text
                            style={styles.devise}
                        >
                            FCFA
                        </Text>
                    </View>

                    {/* Mode + références */}
                    <View
                        style={styles.infoRow}
                    >
                        <View
                            style={styles.modeChip}
                        >
                            <Ionicons
                                name={iconeMode(item.mode_reglement)}
                                size={13}
                                color={BLEU}
                            />
                            <Text
                                style={styles.modeText}
                                numberOfLines={1}
                            >
                                {item.mode_reglement || '—'}
                            </Text>
                        </View>
                        <View
                            style={{
                                alignItems: 'flex-end',
                                flex: 1
                            }}
                        >
                            <Text
                                style={styles.reference}
                                numberOfLines={1}
                            >
                                Loyer {item.id_loyer}
                            </Text>
                            <Text
                                style={styles.reference}
                                numberOfLines={1}
                            >
                                {item.id_paiement}
                            </Text>
                        </View>
                    </View>

                    {/* Quittance */}
                    {estPaye(item.etat) && (
                        <TouchableOpacity
                            style={[
                                styles.btnRecu,
                                enCours && { opacity: 0.6 }
                            ]}
                            onPress={() => downloadRecu(item)}
                            disabled={enCours}
                            activeOpacity={0.85}
                        >
                            {enCours ? (
                                <ActivityIndicator
                                    size="small"
                                    color="white"
                                />
                            ) : (
                                <Ionicons
                                    name="document-text"
                                    size={15}
                                    color="white"
                                />
                            )}
                            <Text
                                style={styles.btnRecuText}
                            >
                                {enCours ? 'Ouverture...' : 'Télécharger la quittance PDF'}
                            </Text>
                        </TouchableOpacity>
                    )}
                </View>
            </View>
        );
    };

    const renderSectionHeader = ({ section }) => {
        if (!section.titre) return null;
        return (
            <View
                style={styles.groupeHeader}
            >
                <View
                    style={styles.groupeIcone}
                >
                    <Ionicons
                        name="home"
                        size={13}
                        color="white"
                    />
                </View>
                <View
                    style={{ flex: 1 }}
                >
                    <Text
                        style={styles.groupeTitre}
                        numberOfLines={1}
                    >
                        {section.titre}
                    </Text>
                    <Text
                        style={styles.groupeSous}
                    >
                        {section.data.length} paiement{section.data.length > 1 ? 's' : ''} • {formatMontant(section.total)} FCFA payés
                    </Text>
                </View>
            </View>
        );
    };

    if (loading) {
        return (
            <View
                style={[
                    styles.container,
                    {
                        justifyContent: 'center',
                        alignItems: 'center'
                    }
                ]}
            >
                <ActivityIndicator
                    color={BLEU}
                    size="large"
                />
            </View>
        );
    }

    const entete = (
        <View>
            {/* ---------- Carte résumé ---------- */}
            <View
                style={styles.hero}
            >
                <View
                    style={styles.cercleGrand}
                />
                <View
                    style={styles.cercleMoyen}
                />
                <Text
                    style={styles.heroLabel}
                >
                    Total payé
                </Text>
                <Text
                    style={styles.heroMontant}
                >
                    {formatMontant(totalPaye)} <Text style={styles.heroDevise}>FCFA</Text>
                </Text>
                <View
                    style={styles.heroStats}
                >
                    <View
                        style={styles.heroStat}
                    >
                        <Text
                            style={styles.heroStatNb}
                        >
                            {base.length}
                        </Text>
                        <Text
                            style={styles.heroStatLabel}
                        >
                            Paiements
                        </Text>
                    </View>
                    <View
                        style={styles.heroSep}
                    />
                    <View
                        style={styles.heroStat}
                    >
                        <Text
                            style={styles.heroStatNb}
                        >
                            {nbQuittances}
                        </Text>
                        <Text
                            style={styles.heroStatLabel}
                        >
                            Quittances
                        </Text>
                    </View>
                    <View
                        style={styles.heroSep}
                    />
                    <View
                        style={styles.heroStat}
                    >
                        <Text
                            style={styles.heroStatNb}
                        >
                            {nbPartiels}
                        </Text>
                        <Text
                            style={styles.heroStatLabel}
                        >
                            Partiels
                        </Text>
                    </View>
                </View>
            </View>

            {/* ---------- Filtre par logement (2+ contrats) ---------- */}
            {plusieursLogements && (
                <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.logementRow}
                >
                    <TouchableOpacity
                        onPress={() => setContratFiltre('TOUS')}
                        style={[
                            styles.logementBtn,
                            contratFiltre === 'TOUS' && styles.logementBtnActif
                        ]}
                        activeOpacity={0.85}
                    >
                        <Text
                            style={[
                                styles.logementText,
                                contratFiltre === 'TOUS' && styles.logementTextActif
                            ]}
                        >
                            Tous les logements
                        </Text>
                    </TouchableOpacity>
                    {logements.map((l, idx) => {
                        const cle = String(l.contrat || '');
                        const actif = contratFiltre === cle;
                        return (
                            <TouchableOpacity
                                key={`log-${cle || idx}`}
                                onPress={() => setContratFiltre(cle)}
                                style={[
                                    styles.logementBtn,
                                    actif && styles.logementBtnActif
                                ]}
                                activeOpacity={0.85}
                            >
                                <Ionicons
                                    name="home"
                                    size={13}
                                    color={actif ? 'white' : BLEU}
                                />
                                <Text
                                    style={[
                                        styles.logementText,
                                        actif && styles.logementTextActif
                                    ]}
                                    numberOfLines={1}
                                >
                                    {/* ✅ Intitulé du local UNIQUEMENT, sans le numéro de contrat */}
                                    {libelleLocal(l)}
                                </Text>
                            </TouchableOpacity>
                        );
                    })}
                </ScrollView>
            )}

            {/* ---------- Recherche ---------- */}
            <View
                style={styles.searchBox}
            >
                <Ionicons
                    name="search"
                    size={16}
                    color={GRIS_CLAIR}
                />
                <TextInput
                    placeholder="Rechercher mois, montant, réf..."
                    placeholderTextColor={GRIS_CLAIR}
                    value={search}
                    onChangeText={setSearch}
                    style={styles.searchInput}
                />
                {search.length > 0 && (
                    <TouchableOpacity
                        onPress={() => setSearch('')}
                    >
                        <Ionicons
                            name="close-circle"
                            size={16}
                            color={GRIS_CLAIR}
                        />
                    </TouchableOpacity>
                )}
            </View>

            {/* ---------- Filtres d'état ---------- */}
            <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filterRow}
            >
                {FILTRES.map((f) => {
                    const actif = filter === f.id;
                    return (
                        <TouchableOpacity
                            key={f.id}
                            onPress={() => setFilter(f.id)}
                            style={[
                                styles.filterChip,
                                actif && styles.filterChipActif
                            ]}
                            activeOpacity={0.85}
                        >
                            <Text
                                style={[
                                    styles.filterText,
                                    actif && styles.filterTextActif
                                ]}
                            >
                                {f.label}
                            </Text>
                        </TouchableOpacity>
                    );
                })}
            </ScrollView>

            {erreur ? (
                <View
                    style={styles.erreurBox}
                >
                    <Ionicons
                        name="alert-circle"
                        size={20}
                        color={ROUGE}
                    />
                    <Text
                        style={styles.erreurText}
                    >
                        {erreur}
                    </Text>
                    <TouchableOpacity
                        onPress={fetchHistorique}
                        style={styles.erreurBtn}
                        activeOpacity={0.85}
                    >
                        <Text
                            style={styles.erreurBtnText}
                        >
                            Réessayer
                        </Text>
                    </TouchableOpacity>
                </View>
            ) : null}
        </View>
    );

    return (
        <View
            style={styles.container}
        >
            <StatusBar
                barStyle="dark-content"
                backgroundColor="#F4F7FB"
            />

            {/* ✅ En-tête fixée en haut, avec marge sous la barre de statut */}
            <View
                style={styles.topBar}
            >
                <TouchableOpacity
                    onPress={() => navigation?.goBack()}
                    style={styles.backBtn}
                >
                    <Ionicons
                        name="arrow-back"
                        size={20}
                        color={ENCRE}
                    />
                </TouchableOpacity>
                <Text
                    style={styles.topTitle}
                >
                    Historique de paiement
                </Text>
                <View
                    style={{ width: 36 }}
                />
            </View>

            <SectionList
                sections={sections}
                keyExtractor={(item, index) => String(item.id_paiement || index)}
                renderItem={renderItem}
                renderSectionHeader={renderSectionHeader}
                stickySectionHeadersEnabled={false}
                ListHeaderComponent={entete}
                contentContainerStyle={styles.listContent}
                showsVerticalScrollIndicator={false}
                refreshControl={
                    <RefreshControl
                        refreshing={refreshing}
                        onRefresh={() => { setRefreshing(true); fetchHistorique(); }}
                        colors={[BLEU]}
                    />
                }
                ListEmptyComponent={
                    !erreur ? (
                        <View
                            style={styles.empty}
                        >
                            <View
                                style={styles.emptyIcone}
                            >
                                <Ionicons
                                    name="receipt-outline"
                                    size={40}
                                    color={GRIS_CLAIR}
                                />
                            </View>
                            <Text
                                style={styles.emptyText}
                            >
                                {search.trim() ? `Aucun résultat pour "${search}"` : 'Aucun paiement trouvé'}
                            </Text>
                            <Text
                                style={styles.emptySub}
                            >
                                {search.trim() ? 'Essayez un autre mot-clé ou changez de filtre.' : 'Vos paiements apparaîtront ici.'}
                            </Text>
                        </View>
                    ) : null
                }
            />
        </View>
    );
}

/* [STRIPPED 66 bytes] */
/*  Styles                                                             */
/* [STRIPPED 66 bytes] */

const styles = StyleSheet.create({

    container: {
        flex: 1,
        backgroundColor: FOND,
    },

    /* ✅ Barre d'en-tête : descendue sous la barre de statut */
    topBar: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        paddingTop: 50,
        paddingBottom: 12,
        backgroundColor: 'white',
        borderBottomWidth: 1,
        borderBottomColor: '#F1F5F9',
    },

    backBtn: {
        width: 36,
        height: 36,
        borderRadius: 18,
        backgroundColor: '#F1F5F9',
        justifyContent: 'center',
        alignItems: 'center',
    },

    topTitle: {
        fontSize: 14,
        fontWeight: '800',
        color: ENCRE,
    },

    listContent: {
        paddingHorizontal: 16,
        paddingTop: 12,
        paddingBottom: 100,
    },

    /* Carte résumé */
    hero: {
        backgroundColor: BLEU,
        borderRadius: 22,
        padding: 18,
        overflow: 'hidden',
        elevation: 4,
        shadowColor: BLEU,
        shadowOffset: {
            width: 0,
            height: 6,
        },
        shadowOpacity: 0.25,
        shadowRadius: 12,
    },

    cercleGrand: {
        position: 'absolute',
        right: -30,
        top: -50,
        width: 140,
        height: 140,
        borderRadius: 70,
        backgroundColor: BLEU_FONCE,
        opacity: 0.55,
    },

    cercleMoyen: {
        position: 'absolute',
        right: 60,
        bottom: -50,
        width: 100,
        height: 100,
        borderRadius: 50,
        backgroundColor: 'rgba(255,255,255,0.1)',
    },

    heroLabel: {
        fontSize: 12,
        color: 'rgba(255,255,255,0.8)',
        fontWeight: '600',
    },

    heroMontant: {
        fontSize: 30,
        fontWeight: '900',
        color: 'white',
        marginTop: 2,
    },

    heroDevise: {
        fontSize: 15,
        fontWeight: '700',
        color: 'rgba(255,255,255,0.85)',
    },

    heroStats: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(255,255,255,0.15)',
        borderRadius: 14,
        paddingVertical: 10,
        marginTop: 14,
    },

    heroStat: {
        flex: 1,
        alignItems: 'center',
    },

    heroStatNb: {
        fontSize: 17,
        fontWeight: '900',
        color: 'white',
    },

    heroStatLabel: {
        fontSize: 10,
        color: 'rgba(255,255,255,0.8)',
        fontWeight: '600',
        marginTop: 1,
    },

    heroSep: {
        width: 1,
        height: 26,
        backgroundColor: 'rgba(255,255,255,0.25)',
    },

    /* Filtre logements */
    logementRow: {
        paddingTop: 14,
        gap: 8,
    },

    logementBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: 'white',
        borderWidth: 1,
        borderColor: '#E2E8F0',
        borderRadius: 20,
        paddingHorizontal: 13,
        paddingVertical: 8,
    },

    logementBtnActif: {
        backgroundColor: BLEU,
        borderColor: BLEU,
    },

    logementText: {
        fontSize: 12,
        fontWeight: '700',
        color: '#334155',
        maxWidth: 200,
    },

    logementTextActif: {
        color: 'white',
    },

    /* Recherche */
    searchBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'white',
        marginTop: 14,
        borderRadius: 14,
        paddingHorizontal: 12,
        height: 44,
        borderWidth: 1,
        borderColor: '#E2E8F0',
        gap: 8,
    },

    searchInput: {
        flex: 1,
        fontSize: 13,
        color: ENCRE,
        fontWeight: '500',
    },

    /* Filtres d'état */
    filterRow: {
        paddingTop: 12,
        paddingBottom: 6,
        gap: 6,
    },

    filterChip: {
        paddingHorizontal: 14,
        paddingVertical: 7,
        borderRadius: 20,
        backgroundColor: 'white',
        borderWidth: 1,
        borderColor: '#E2E8F0',
    },

    filterChipActif: {
        backgroundColor: ENCRE,
        borderColor: ENCRE,
    },

    filterText: {
        fontSize: 11.5,
        fontWeight: '700',
        color: GRIS,
    },

    filterTextActif: {
        color: 'white',
    },

    /* En-tête de groupe (contrat) */
    groupeHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        backgroundColor: BLEU_CLAIR,
        borderRadius: 14,
        paddingHorizontal: 12,
        paddingVertical: 10,
        marginTop: 14,
        marginBottom: 10,
    },

    groupeIcone: {
        width: 28,
        height: 28,
        borderRadius: 9,
        backgroundColor: BLEU,
        alignItems: 'center',
        justifyContent: 'center',
    },

    groupeTitre: {
        fontSize: 12.5,
        fontWeight: '800',
        color: BLEU,
    },

    groupeSous: {
        fontSize: 10.5,
        color: GRIS,
        marginTop: 2,
    },

    /* Carte paiement */
    card: {
        flexDirection: 'row',
        backgroundColor: 'white',
        borderRadius: 18,
        marginTop: 10,
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: '#EAF0F7',
        elevation: 1,
    },

    rail: {
        width: 5,
    },

    cardBody: {
        flex: 1,
        padding: 14,
    },

    cardHeader: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 8,
    },

    mois: {
        fontSize: 15,
        fontWeight: '800',
        color: ENCRE,
    },

    sousTitre: {
        fontSize: 11,
        color: GRIS,
        marginTop: 3,
    },

    badge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingHorizontal: 9,
        paddingVertical: 4,
        borderRadius: 20,
    },

    badgeText: {
        fontSize: 10,
        fontWeight: '800',
    },

    montantRow: {
        flexDirection: 'row',
        alignItems: 'flex-end',
        gap: 5,
        marginTop: 12,
    },

    montant: {
        fontSize: 24,
        fontWeight: '900',
        color: ENCRE,
    },

    devise: {
        fontSize: 12,
        fontWeight: '700',
        color: GRIS,
        marginBottom: 4,
    },

    infoRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginTop: 12,
        paddingTop: 12,
        borderTopWidth: 1,
        borderTopColor: '#F1F5F9',
        gap: 10,
    },

    modeChip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: BLEU_CLAIR,
        borderRadius: 10,
        paddingHorizontal: 10,
        paddingVertical: 6,
        maxWidth: '55%',
    },

    modeText: {
        fontSize: 11,
        fontWeight: '700',
        color: BLEU,
        flexShrink: 1,
    },

    reference: {
        fontSize: 10,
        color: GRIS_CLAIR,
        marginTop: 1,
    },

    btnRecu: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 7,
        backgroundColor: BLEU,
        borderRadius: 12,
        height: 42,
        marginTop: 14,
    },

    btnRecuText: {
        color: 'white',
        fontSize: 12,
        fontWeight: '800',
    },

    /* États vides / erreur */
    empty: {
        alignItems: 'center',
        marginTop: 40,
        gap: 8,
    },

    emptyIcone: {
        width: 80,
        height: 80,
        borderRadius: 40,
        backgroundColor: '#E8EEF6',
        alignItems: 'center',
        justifyContent: 'center',
    },

    emptyText: {
        color: ENCRE,
        fontWeight: '800',
        fontSize: 15,
        marginTop: 6,
    },

    emptySub: {
        fontSize: 12,
        color: GRIS,
        textAlign: 'center',
        paddingHorizontal: 30,
    },

    erreurBox: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        backgroundColor: ROUGE_CLAIR,
        borderRadius: 12,
        padding: 12,
        marginTop: 12,
    },

    erreurText: {
        flex: 1,
        fontSize: 12,
        color: '#991B1B',
    },

    erreurBtn: {
        backgroundColor: ROUGE,
        borderRadius: 8,
        paddingHorizontal: 12,
        paddingVertical: 6,
    },

    erreurBtnText: {
        color: 'white',
        fontSize: 11,
        fontWeight: '800',
    },

});