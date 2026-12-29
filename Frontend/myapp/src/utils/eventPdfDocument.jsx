// The designed A4 event guide. Loaded only when someone taps "Download PDF".
import { Children } from "react";
import { Document, Font, Image, Link, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import notoRegular from "@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff?url";
import notoSemibold from "@fontsource/noto-sans/files/noto-sans-latin-600-normal.woff?url";
import notoBold from "@fontsource/noto-sans/files/noto-sans-latin-700-normal.woff?url";
import notoExtRegular from "@fontsource/noto-sans/files/noto-sans-latin-ext-400-normal.woff?url";
import notoExtBold from "@fontsource/noto-sans/files/noto-sans-latin-ext-700-normal.woff?url";

Font.register({
    family: "Noto",
    fonts: [
        { src: notoRegular, fontWeight: 400 },
        { src: notoSemibold, fontWeight: 600 },
        { src: notoBold, fontWeight: 700 },
    ],
});
// The main font file has no ₹ sign, so the rupee symbol uses this one.
Font.register({
    family: "NotoExt",
    fonts: [
        { src: notoExtRegular, fontWeight: 400 },
        { src: notoExtBold, fontWeight: 700 },
    ],
});
// Never split words with hyphens.
Font.registerHyphenationCallback((word) => [word]);

const C = {
    ink: "#111827",
    body: "#374151",
    muted: "#6B7280",
    line: "#E5E7EB",
    soft: "#F6F5F2",
    dark: "#0B0F14",
    accent: "#D97706",
    accentSoft: "#FEF3C7",
    green: "#047857",
    red: "#B91C1C",
};

const s = StyleSheet.create({
    page: { fontFamily: "Noto", fontSize: 9.5, color: C.body, paddingBottom: 46, lineHeight: 1.45 },
    // Cover
    hero: { height: 300, backgroundColor: C.dark, position: "relative" },
    heroImg: { position: "absolute", top: 0, left: 0, width: "100%", height: 300, objectFit: "cover" },
    heroShade: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.5)" },
    heroTop: { position: "absolute", top: 26, left: 36, right: 36, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
    logo: { width: 62, height: 34, objectFit: "contain" },
    guideTag: { color: "#FFFFFF", fontSize: 7, fontWeight: 700, letterSpacing: 1.6, borderWidth: 1, borderColor: "rgba(255,255,255,0.7)", paddingVertical: 4, paddingHorizontal: 8, borderRadius: 3 },
    heroText: { position: "absolute", left: 36, right: 36, bottom: 26 },
    eyebrow: { color: "#FCD34D", fontSize: 8, fontWeight: 700, letterSpacing: 1.8, textTransform: "uppercase" },
    title: { color: "#FFFFFF", fontSize: 25, fontWeight: 700, lineHeight: 1.15, marginTop: 6 },
    heroLocation: { color: "#E5E7EB", fontSize: 10.5, marginTop: 6 },
    // Body
    body: { paddingHorizontal: 36, paddingTop: 22 },
    summaryRow: { flexDirection: "row", gap: 16 },
    summaryLeft: { flex: 1 },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: 5, marginBottom: 10 },
    chip: { fontSize: 8, fontWeight: 600, color: C.ink, backgroundColor: C.soft, borderRadius: 10, paddingVertical: 3, paddingHorizontal: 8, textTransform: "capitalize" },
    description: { fontSize: 10, color: C.body, lineHeight: 1.55 },
    priceBox: { width: 168, backgroundColor: C.dark, borderRadius: 8, padding: 14, color: "#FFFFFF" },
    priceLabel: { fontSize: 7.5, color: "#D1D5DB", letterSpacing: 1.2, textTransform: "uppercase" },
    priceValue: { fontSize: 22, fontWeight: 700, color: "#FFFFFF", marginTop: 3, lineHeight: 1.25 },
    priceUnit: { fontSize: 8, color: "#D1D5DB", marginTop: 1 },
    priceDivider: { height: 1, backgroundColor: "rgba(255,255,255,0.15)", marginVertical: 9 },
    priceSmall: { fontSize: 8.5, color: "#F9FAFB", marginTop: 1 },
    priceSmallMuted: { fontSize: 8, color: "#9CA3AF" },
    factsGrid: { flexDirection: "row", flexWrap: "wrap", marginTop: 16, borderTopWidth: 1, borderLeftWidth: 1, borderColor: C.line, borderRadius: 4 },
    fact: { width: "33.333%", paddingVertical: 8, paddingHorizontal: 10, borderRightWidth: 1, borderBottomWidth: 1, borderColor: C.line },
    factLabel: { fontSize: 7, color: C.muted, letterSpacing: 0.8, textTransform: "uppercase" },
    factValue: { fontSize: 9.5, fontWeight: 600, color: C.ink, marginTop: 2 },
    // Sections
    section: { marginTop: 22 },
    sectionHead: { flexDirection: "row", alignItems: "center", marginBottom: 9 },
    sectionBar: { width: 4, height: 14, backgroundColor: C.accent, borderRadius: 2, marginRight: 7 },
    sectionTitle: { fontSize: 13, fontWeight: 700, color: C.ink, lineHeight: 1.25 },
    paragraph: { fontSize: 9.5, color: C.body, marginBottom: 3 },
    // Batches table
    table: { borderWidth: 1, borderColor: C.line, borderRadius: 4 },
    tr: { flexDirection: "row", borderBottomWidth: 1, borderLeftWidth: 1, borderRightWidth: 1, borderColor: C.line },
    trHead: { borderTopWidth: 1, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
    trLast: { borderBottomLeftRadius: 4, borderBottomRightRadius: 4 },
    th: { backgroundColor: C.soft, fontSize: 7.5, fontWeight: 700, color: C.muted, letterSpacing: 0.6, textTransform: "uppercase", paddingVertical: 6, paddingHorizontal: 8 },
    td: { fontSize: 9, color: C.ink, paddingVertical: 6, paddingHorizontal: 8 },
    colDate: { width: "26%" },
    colPickup: { width: "38%" },
    colTime: { width: "16%" },
    colPrice: { width: "20%", textAlign: "right" },
    tableNote: { fontSize: 8, color: C.muted, marginTop: 5 },
    nightTag: { fontSize: 7.5, color: "#B45309", fontWeight: 700, marginTop: 2 },
    tripOn: { fontSize: 7.5, color: C.muted, marginTop: 1 },
    // Itinerary
    day: { flexDirection: "row", marginBottom: 12 },
    dayBadge: { width: 46, alignItems: "center" },
    dayBadgeBox: { width: 40, borderRadius: 6, backgroundColor: C.dark, paddingVertical: 5, alignItems: "center" },
    dayBadgeSmall: { fontSize: 6.5, color: "#D1D5DB", letterSpacing: 1 },
    dayBadgeNum: { fontSize: 14, fontWeight: 700, color: "#FFFFFF", lineHeight: 1.1 },
    dayBody: { flex: 1, borderLeftWidth: 1, borderColor: C.line, paddingLeft: 12 },
    dayTitle: { fontSize: 11, fontWeight: 700, color: C.ink, marginBottom: 4, lineHeight: 1.3 },
    step: { flexDirection: "row", paddingVertical: 2.5 },
    stepTime: { width: 62, fontSize: 8.5, fontWeight: 700, color: C.accent },
    stepText: { flex: 1, fontSize: 9.2, color: C.body },
    stepHeading: { fontSize: 9, fontWeight: 700, color: C.ink, marginTop: 4, marginBottom: 1 },
    dayNote: { marginTop: 5, borderRadius: 4, backgroundColor: "#FFF7ED", paddingVertical: 5, paddingHorizontal: 8, fontSize: 9, color: C.body },
    dayNoteLabel: { fontWeight: 700, color: "#B45309" },
    // Lists
    twoCol: { flexDirection: "row", gap: 14 },
    col: { flex: 1 },
    listCard: { borderWidth: 1, borderColor: C.line, borderRadius: 6, padding: 11 },
    listCardTitle: { fontSize: 9.5, fontWeight: 700, marginBottom: 6 },
    bulletRow: { flexDirection: "row", marginBottom: 3.5 },
    bulletDot: { width: 5, height: 5, borderRadius: 2.5, marginTop: 4.2, marginRight: 7 },
    bulletText: { flex: 1, fontSize: 9.2, color: C.body },
    bulletHeading: { fontSize: 9.2, fontWeight: 700, color: C.ink, marginTop: 4, marginBottom: 3 },
    // Photos
    photos: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
    photo: { width: 170, height: 112, objectFit: "cover", borderRadius: 4 },
    // Contact card
    contact: { marginTop: 24, backgroundColor: C.dark, borderRadius: 10, padding: 18, flexDirection: "row", gap: 16, alignItems: "center" },
    contactLeft: { flex: 1 },
    contactTitle: { fontSize: 17, fontWeight: 700, color: "#FFFFFF", marginTop: 4, lineHeight: 1.25 },
    contactText: { fontSize: 9, color: "#D1D5DB", marginTop: 4, marginBottom: 8 },
    contactRow: { flexDirection: "row", marginTop: 3 },
    contactKey: { width: 58, fontSize: 8, color: "#9CA3AF", textTransform: "uppercase", letterSpacing: 0.6, paddingTop: 1 },
    contactVal: { flex: 1, fontSize: 9, color: "#FFFFFF", textDecoration: "none" },
    bookButton: { marginTop: 10, alignSelf: "flex-start", backgroundColor: "#FCD34D", color: C.dark, fontSize: 9.5, fontWeight: 700, paddingVertical: 7, paddingHorizontal: 14, borderRadius: 14, textDecoration: "none" },
    qrWrap: { alignItems: "center" },
    qr: { width: 96, height: 96, backgroundColor: "#FFFFFF", borderRadius: 6, padding: 4 },
    qrText: { fontSize: 7, color: "#D1D5DB", letterSpacing: 1, marginTop: 5 },
    // Footer
    footer: { position: "absolute", left: 36, right: 36, top: 812, flexDirection: "row", justifyContent: "space-between", borderTopWidth: 1, borderColor: C.line, paddingTop: 6, fontSize: 7.5, color: C.muted },
});

const rupee = { fontFamily: "NotoExt" };

function Price({ value, style }) {
    return (
        <Text style={style}>
            <Text style={rupee}>₹</Text>
            {Math.round(Number(value)).toLocaleString("en-IN")}
        </Text>
    );
}

// The heading is kept on the same page as the first item under it,
// so a section title is never left alone at the bottom of a page.
function Section({ title, children, breakBefore = false }) {
    const [first, ...rest] = Children.toArray(children);
    return (
        <View style={s.section} break={breakBefore}>
            <View wrap={false}>
                <View style={s.sectionHead}>
                    <View style={s.sectionBar} />
                    <Text style={s.sectionTitle}>{title}</Text>
                </View>
                {first}
            </View>
            {rest}
        </View>
    );
}

/** Bullet rows (returned as an array so Section can keep the first one with its title). */
function bullets(items, color = C.accent) {
    return items.map((item, index) => (typeof item === "object" && item?.heading ? (
        <Text key={index} style={s.bulletHeading} minPresenceAhead={14}>{item.text}</Text>
    ) : (
        <View key={index} style={s.bulletRow} wrap={false}>
            <View style={[s.bulletDot, { backgroundColor: color }]} />
            <Text style={s.bulletText}>{typeof item === "object" ? item.text : item}</Text>
        </View>
    )));
}

export default function EventPdfDocument({ data }) {
    const {
        title, location, eventType, description, chips, facts, price, nextBatch, batches, discount,
        itinerary, note, highlights, included, excluded, thingsToCarry, safety, cancellation, fitness,
        images, logo, qr, eventUrl, whatsappUrl, phone, email, address,
    } = data;

    return (
        <Document title={`${title} – Living The Adventure`} author="Living The Adventure" subject="Event guide">
            <Page size="A4" style={s.page}>

                <View style={s.footer} fixed>
                    <Text>Living The Adventure · livingtheadventure.in</Text>
                    <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
                </View>
                {/* Cover */}
                <View style={s.hero}>
                    {images.hero && <Image src={images.hero} style={s.heroImg} />}
                    <View style={s.heroShade} />
                    <View style={s.heroTop}>
                        {logo ? <Image src={logo} style={s.logo} /> : <Text style={{ color: "#FFFFFF", fontWeight: 700 }}>LIVING THE ADVENTURE</Text>}
                        <Text style={s.guideTag}>EVENT GUIDE</Text>
                    </View>
                    <View style={s.heroText}>
                        <Text style={s.eyebrow}>{eventType || "Adventure"} · Living The Adventure</Text>
                        <Text style={s.title}>{title}</Text>
                        {location ? <Text style={s.heroLocation}>{location}</Text> : null}
                    </View>
                </View>

                <View style={s.body}>
                    <View style={s.summaryRow}>
                        <View style={s.summaryLeft}>
                            {chips.length > 0 && (
                                <View style={s.chips}>
                                    {chips.map((chip) => <Text key={chip} style={s.chip}>{chip}</Text>)}
                                </View>
                            )}
                            {description ? <Text style={s.description}>{description}</Text> : null}
                        </View>
                        <View style={s.priceBox}>
                            {price ? (
                                <>
                                    <Text style={s.priceLabel}>Starting from</Text>
                                    <Price value={price} style={s.priceValue} />
                                    <Text style={s.priceUnit}>per person</Text>
                                </>
                            ) : (
                                <>
                                    <Text style={s.priceLabel}>Dates & price</Text>
                                    <Text style={[s.priceValue, { fontSize: 13 }]}>Announcing soon</Text>
                                </>
                            )}
                            <View style={s.priceDivider} />
                            <Text style={s.priceSmallMuted}>Next pickup</Text>
                            <Text style={s.priceSmall}>{nextBatch || "To be announced"}</Text>
                            <Link src={eventUrl} style={[s.bookButton, { marginTop: 10 }]}>Book online</Link>
                        </View>
                    </View>

                    {facts.length > 0 && (
                        <View style={s.factsGrid}>
                            {facts.map(([label, value]) => (
                                <View key={label} style={s.fact}>
                                    <Text style={s.factLabel}>{label}</Text>
                                    <Text style={s.factValue}>{value}</Text>
                                </View>
                            ))}
                        </View>
                    )}

                    {batches.length > 0 && (
                        <Section title="Upcoming batches & pickup points">
                            <View style={[s.tr, s.trHead]}>
                                    <Text style={[s.th, s.colDate]}>Pickup date</Text>
                                    <Text style={[s.th, s.colPickup]}>Pickup point</Text>
                                    <Text style={[s.th, s.colTime]}>Time</Text>
                                    <Text style={[s.th, s.colPrice]}>Price / person</Text>
                            </View>
                            {batches.map((row, index) => (
                                    <View key={index} style={index === batches.length - 1 ? [s.tr, s.trLast] : s.tr} wrap={false}>
                                        <View style={[s.td, s.colDate]}>
                                            <Text style={{ fontWeight: 600 }}>{row.date}</Text>
                                            {row.tripDate ? (
                                                <>
                                                    {row.nightBefore ? <Text style={s.nightTag}>Night before the trip</Text> : null}
                                                    <Text style={s.tripOn}>Trip on {row.tripDate}</Text>
                                                </>
                                            ) : null}
                                        </View>
                                        <Text style={[s.td, s.colPickup]}>{row.pickup}</Text>
                                        <Text style={[s.td, s.colTime]}>{row.time}</Text>
                                        {row.price ? <Price value={row.price} style={[s.td, s.colPrice, { fontWeight: 700 }]} /> : <Text style={[s.td, s.colPrice]}>—</Text>}
                                    </View>
                            ))}
                            {discount ? (
                                <Text style={s.tableNote}>
                                    {discount.label}: {discount.isPercent ? `${discount.value}%` : <Text><Text style={rupee}>₹</Text>{Math.round(discount.value).toLocaleString("en-IN")}</Text>} off per person{discount.min ? ` for groups of ${discount.min}+` : ""}. Prices can differ by pickup point.
                                </Text>
                            ) : <Text style={s.tableNote}>Prices can differ by pickup point.</Text>}
                        </Section>
                    )}

                    {itinerary.length > 0 && (
                        <Section title="Day-wise itinerary">
                            {itinerary.map((day, index) => (
                                <View key={index} style={s.day} minPresenceAhead={40}>
                                    <View style={s.dayBadge}>
                                        <View style={s.dayBadgeBox}>
                                            <Text style={s.dayBadgeSmall}>DAY</Text>
                                            <Text style={s.dayBadgeNum}>{index + 1}</Text>
                                        </View>
                                    </View>
                                    <View style={s.dayBody}>
                                        <Text style={s.dayTitle}>{day.title}</Text>
                                        {day.steps.map((step, stepIndex) => (
                                            step.heading
                                                ? <Text key={stepIndex} style={s.stepHeading}>{step.text}</Text>
                                                : (
                                                    <View key={stepIndex} style={s.step} wrap={false}>
                                                        <Text style={s.stepTime}>{step.time}</Text>
                                                        <Text style={s.stepText}>{step.text}</Text>
                                                    </View>
                                                )
                                        ))}
                                        {day.note ? <Text style={s.dayNote}><Text style={s.dayNoteLabel}>Note: </Text>{day.note}</Text> : null}
                                    </View>
                                </View>
                            ))}
                        </Section>
                    )}

                    {note.length > 0 && (
                        <Section title="Please note">
                            {bullets(note)}
                        </Section>
                    )}

                    {highlights.length > 0 && (
                        <Section title="Highlights">
                            {bullets(highlights)}
                        </Section>
                    )}

                    {(included.length > 0 || excluded.length > 0) && (
                        <Section title="What's included">
                            <View style={s.twoCol}>
                                {included.length > 0 && (
                                    <View style={[s.col, s.listCard]}>
                                        <Text style={[s.listCardTitle, { color: C.green }]}>Included</Text>
                                        {bullets(included, C.green)}
                                    </View>
                                )}
                                {excluded.length > 0 && (
                                    <View style={[s.col, s.listCard]}>
                                        <Text style={[s.listCardTitle, { color: C.red }]}>Not included</Text>
                                        {bullets(excluded, C.red)}
                                    </View>
                                )}
                            </View>
                        </Section>
                    )}

                    {thingsToCarry.length > 0 && (
                        <Section title="Things to carry">
                            {bullets(thingsToCarry)}
                        </Section>
                    )}

                    {fitness.length > 0 && (
                        <Section title="Fitness & age">
                            {bullets(fitness)}
                        </Section>
                    )}

                    {images.gallery.length > 0 && (
                        <Section title="Photos">
                            <View style={s.photos}>
                                {images.gallery.map((src, index) => <Image key={index} src={src} style={s.photo} />)}
                            </View>
                        </Section>
                    )}

                    {safety.length > 0 && (
                        <Section title="Safety guidelines">
                            {bullets(safety, C.muted)}
                        </Section>
                    )}

                    {cancellation.length > 0 && (
                        <Section title="Cancellation policy">
                            {bullets(cancellation, C.muted)}
                        </Section>
                    )}

                    {/* Booking card */}
                    <View style={s.contact} wrap={false}>
                        <View style={s.contactLeft}>
                            <Text style={s.eyebrow}>Ready to join us?</Text>
                            <Text style={s.contactTitle}>Book your spot online</Text>
                            <Text style={s.contactText}>Pick your date and pickup point, then pay securely on our website.</Text>
                            <View style={s.contactRow}><Text style={s.contactKey}>Website</Text><Link src={eventUrl} style={s.contactVal}>{eventUrl.replace(/^https:\/\//, "")}</Link></View>
                            <View style={s.contactRow}><Text style={s.contactKey}>WhatsApp</Text><Link src={whatsappUrl} style={s.contactVal}>{phone}</Link></View>
                            <View style={s.contactRow}><Text style={s.contactKey}>Email</Text><Link src={`mailto:${email}`} style={s.contactVal}>{email}</Link></View>
                            <View style={s.contactRow}><Text style={s.contactKey}>Address</Text><Text style={[s.contactVal, { color: "#D1D5DB" }]}>{address}</Text></View>
                        </View>
                        {qr && (
                            <View style={s.qrWrap}>
                                <Image src={qr} style={s.qr} />
                                <Text style={s.qrText}>SCAN TO BOOK</Text>
                            </View>
                        )}
                    </View>
                </View>
            </Page>
        </Document>
    );
}
