// One-page booking ticket (PDF). Loaded only when someone taps "Download ticket".
import { Document, Font, Image, Link, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import notoRegular from "@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff?url";
import notoSemibold from "@fontsource/noto-sans/files/noto-sans-latin-600-normal.woff?url";
import notoBold from "@fontsource/noto-sans/files/noto-sans-latin-700-normal.woff?url";
import notoExtRegular from "@fontsource/noto-sans/files/noto-sans-latin-ext-400-normal.woff?url";
import notoExtBold from "@fontsource/noto-sans/files/noto-sans-latin-ext-700-normal.woff?url";

Font.register({
    family: "TicketNoto",
    fonts: [
        { src: notoRegular, fontWeight: 400 },
        { src: notoSemibold, fontWeight: 600 },
        { src: notoBold, fontWeight: 700 },
    ],
});
// The main font file has no ₹ sign, so amounts use this one.
Font.register({
    family: "TicketNotoExt",
    fonts: [
        { src: notoExtRegular, fontWeight: 400 },
        { src: notoExtBold, fontWeight: 700 },
    ],
});
Font.registerHyphenationCallback((word) => [word]);

const C = {
    ink: "#111111",
    body: "#3F3F46",
    muted: "#71717A",
    line: "#E4E4E7",
    soft: "#F4F4F5",
    dark: "#0A0A0A",
    green: "#047857",
};

const s = StyleSheet.create({
    page: { fontFamily: "TicketNoto", fontSize: 9.5, color: C.body, padding: 36, lineHeight: 1.4 },
    card: { borderWidth: 1, borderColor: C.line, borderRadius: 10, overflow: "hidden" },
    head: { backgroundColor: C.dark, paddingVertical: 18, paddingHorizontal: 22, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
    logo: { width: 70, height: 38, objectFit: "contain" },
    brand: { color: "#FFFFFF", fontSize: 12, fontWeight: 700 },
    headRight: { alignItems: "flex-end" },
    tag: { color: "#FFFFFF", fontSize: 7.5, fontWeight: 700, letterSpacing: 1.6 },
    status: { marginTop: 5, color: "#FFFFFF", fontSize: 8, fontWeight: 600, borderWidth: 1, borderColor: "rgba(255,255,255,0.6)", borderRadius: 8, paddingVertical: 2, paddingHorizontal: 8 },
    section: { paddingHorizontal: 22, paddingVertical: 16 },
    eyebrow: { fontSize: 7.5, fontWeight: 700, color: C.muted, letterSpacing: 1.4, textTransform: "uppercase" },
    title: { marginTop: 4, fontSize: 18, fontWeight: 700, color: C.ink, lineHeight: 1.2 },
    location: { marginTop: 3, fontSize: 9.5, color: C.muted },
    grid: { flexDirection: "row", flexWrap: "wrap", borderTopWidth: 1, borderColor: C.line },
    cell: { width: "50%", paddingVertical: 10, paddingHorizontal: 22, borderBottomWidth: 1, borderColor: C.line },
    label: { fontSize: 7, fontWeight: 700, color: C.muted, letterSpacing: 1.2, textTransform: "uppercase" },
    value: { marginTop: 3, fontSize: 10, fontWeight: 600, color: C.ink, lineHeight: 1.35 },
    split: { flexDirection: "row", gap: 18, paddingHorizontal: 22, paddingVertical: 16 },
    payBox: { flex: 1 },
    row: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 },
    rowLabel: { fontSize: 9.5, color: C.body },
    money: { fontFamily: "TicketNotoExt", fontSize: 9.5, color: C.ink },
    totalRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 6, paddingTop: 8, borderTopWidth: 1, borderColor: C.line },
    totalLabel: { fontSize: 10.5, fontWeight: 700, color: C.ink },
    total: { fontFamily: "TicketNotoExt", fontSize: 15, fontWeight: 700, color: C.ink, lineHeight: 1.2 },
    qrBox: { width: 132, alignItems: "center", borderWidth: 1, borderColor: C.line, borderRadius: 8, padding: 10 },
    qr: { width: 104, height: 104 },
    qrHint: { marginTop: 5, fontSize: 7, color: C.muted, textAlign: "center" },
    refRow: { backgroundColor: C.soft, paddingHorizontal: 22, paddingVertical: 10 },
    ref: { marginTop: 2, fontSize: 9.5, fontWeight: 600, color: C.ink },
    notes: { marginTop: 18 },
    noteTitle: { fontSize: 10, fontWeight: 700, color: C.ink, marginBottom: 6 },
    bulletRow: { flexDirection: "row", marginBottom: 4 },
    bullet: { width: 10, color: C.muted },
    bulletText: { flex: 1, fontSize: 9, color: C.body },
    footer: { marginTop: 20, paddingTop: 12, borderTopWidth: 1, borderColor: C.line, flexDirection: "row", justifyContent: "space-between" },
    footText: { fontSize: 8, color: C.muted, lineHeight: 1.5 },
    footLink: { fontSize: 8, color: C.ink, textDecoration: "none", fontWeight: 600 },
});

const NOTES = [
    "Please reach the pickup point 15 minutes before the pickup time.",
    "Carry a valid government photo ID for every traveller.",
    "Show this ticket (printed or on your phone) to the trip coordinator.",
    "For changes or cancellations, contact us with your booking reference.",
];

export default function BookingTicketDocument({ data }) {
    return (
        <Document title={`Ticket - ${data.title}`} author="Living The Adventure">
            <Page size="A4" style={s.page}>
                <View style={s.card}>
                    <View style={s.head}>
                        {data.logo ? <Image src={data.logo} style={s.logo} /> : <Text style={s.brand}>Living The Adventure</Text>}
                        <View style={s.headRight}>
                            <Text style={s.tag}>E-TICKET</Text>
                            <Text style={s.status}>{data.status}</Text>
                        </View>
                    </View>

                    <View style={s.section}>
                        <Text style={s.eyebrow}>Your adventure</Text>
                        <Text style={s.title}>{data.title}</Text>
                        {data.location ? <Text style={s.location}>{data.location}</Text> : null}
                    </View>

                    <View style={s.grid}>
                        {data.details.map(([label, value]) => (
                            <View key={label} style={s.cell}>
                                <Text style={s.label}>{label}</Text>
                                <Text style={s.value}>{value}</Text>
                            </View>
                        ))}
                    </View>

                    <View style={s.split}>
                        {data.payment ? <View style={s.payBox}>
                            <Text style={[s.label, { marginBottom: 6 }]}>Payment summary</Text>
                            {data.payment.map(([label, value]) => (
                                <View key={label.text} style={s.row}>
                                    <Text style={s.rowLabel}>
                                        {label.amount ? <Text style={s.money}>{label.amount}</Text> : null}
                                        {label.text}
                                    </Text>
                                    <Text style={s.money}>{value}</Text>
                                </View>
                            ))}
                            <View style={s.totalRow}>
                                <Text style={s.totalLabel}>Total paid</Text>
                                <Text style={s.total}>{data.total}</Text>
                            </View>
                        </View> : null}
                        {data.qr ? (
                            <View style={s.qrBox}>
                                <Image src={data.qr} style={s.qr} />
                                <Text style={s.qrHint}>Booking reference</Text>
                            </View>
                        ) : null}
                    </View>

                    <View style={s.refRow}>
                        <Text style={s.label}>Booking reference</Text>
                        <Text style={s.ref}>{data.reference}</Text>
                    </View>
                </View>

                <View style={s.notes}>
                    <Text style={s.noteTitle}>Good to know</Text>
                    {NOTES.map((note) => (
                        <View key={note} style={s.bulletRow}>
                            <Text style={s.bullet}>•</Text>
                            <Text style={s.bulletText}>{note}</Text>
                        </View>
                    ))}
                </View>

                <View style={s.footer}>
                    <View>
                        <Text style={s.footText}>Living The Adventure</Text>
                        <Text style={s.footText}>{data.address}</Text>
                        <Text style={s.footText}>Booked on {data.bookedOn}</Text>
                    </View>
                    <View style={{ alignItems: "flex-end" }}>
                        <Text style={s.footText}>{data.phone}</Text>
                        <Link src={`mailto:${data.email}`} style={s.footLink}>{data.email}</Link>
                        <Link src={data.eventUrl} style={s.footLink}>View event online</Link>
                    </View>
                </View>
            </Page>
        </Document>
    );
}
