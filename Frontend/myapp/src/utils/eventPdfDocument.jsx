// The designed A4 event guide, in the look of the website: black pages, the photo with the
// name picture on top, amber accents. Loaded only when someone taps "Download PDF".
import { Children } from "react";
import { COVER } from "./pdfCover.js";
import { Document, Font, Image, Link, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import notoRegular from "@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff?url";
import notoSemibold from "@fontsource/noto-sans/files/noto-sans-latin-600-normal.woff?url";
import notoBold from "@fontsource/noto-sans/files/noto-sans-latin-700-normal.woff?url";
import notoExtRegular from "@fontsource/noto-sans/files/noto-sans-latin-ext-400-normal.woff?url";
import notoExtBold from "@fontsource/noto-sans/files/noto-sans-latin-ext-700-normal.woff?url";
import bebas from "@fontsource/bebas-neue/files/bebas-neue-latin-400-normal.woff?url";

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
// The poster font of the website, for trips without a name picture.
Font.register({ family: "Bebas", src: bebas });
// Never split words with hyphens.
Font.registerHyphenationCallback((word) => [word]);

const C = {
    page: "#0A0A0A",
    card: "#151515",
    line: "#2B2B2B",
    ink: "#FFFFFF",
    body: "#D4D4D4",
    muted: "#A3A3A3",
    amber: "#FCD34D",
    amberCard: "#241C0B",
    amberLine: "#5C4512",
    green: "#34D399",
    red: "#F87171",
};

const TOP = 34;

const s = StyleSheet.create({
    page: { fontFamily: ["Noto", "NotoExt"], fontSize: 9.5, color: C.body, backgroundColor: C.page, paddingTop: TOP, paddingBottom: 50, lineHeight: 1.45 },
    // Cover (the photo already has its dark shade, so it melts into the black page)
    hero: { height: COVER.height, marginTop: -TOP, position: "relative" },
    heroImg: { position: "absolute", top: 0, left: 0, width: COVER.width, height: COVER.height, objectFit: "cover" },
    heroTop: { position: "absolute", top: 26, left: 36, right: 36, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
    logo: { width: 70, height: 38, objectFit: "contain" },
    guideTag: { color: "#FFFFFF", fontSize: 8, lineHeight: 1.2, fontWeight: 600, borderWidth: 1, borderColor: "#8A8A8A", paddingTop: 5, paddingBottom: 4, paddingHorizontal: 11, borderRadius: 11 },
    heroText: { position: "absolute", left: 36, right: 36, bottom: 8 },
    title: { fontFamily: "Bebas", color: "#FFFFFF", fontSize: 40, lineHeight: 1.05, letterSpacing: 1.5 },
    heroLocation: { color: "#E5E5E5", fontSize: 10.5, marginTop: 8 },
    // Body
    body: { paddingHorizontal: 36, paddingTop: 14 },
    summaryRow: { flexDirection: "row", gap: 18 },
    summaryLeft: { flex: 1 },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: 5, marginBottom: 10 },
    chip: { fontSize: 8, lineHeight: 1.2, fontWeight: 600, color: "#FFFFFF", borderWidth: 1, borderColor: "#4A4A4A", borderRadius: 10, paddingTop: 4, paddingBottom: 3, paddingHorizontal: 9, textTransform: "capitalize" },
    description: { fontSize: 10, color: C.body, lineHeight: 1.55 },
    priceBox: { width: 172, alignSelf: "flex-start", backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 10, padding: 14 },
    priceLabel: { fontSize: 8.5, color: C.muted },
    priceValue: { fontSize: 23, fontWeight: 700, color: "#FFFFFF", marginTop: 2, lineHeight: 1.25 },
    priceUnit: { fontSize: 8.5, color: C.muted, marginTop: 1 },
    priceDivider: { height: 1, backgroundColor: C.line, marginVertical: 9 },
    priceSmall: { fontSize: 9, fontWeight: 600, color: "#FFFFFF", marginTop: 1 },
    button: { marginTop: 11, backgroundColor: "#FFFFFF", color: "#0A0A0A", fontSize: 9.5, fontWeight: 700, paddingVertical: 7, paddingHorizontal: 18, borderRadius: 15, textAlign: "center", textDecoration: "none" },
    factsGrid: { flexDirection: "row", flexWrap: "wrap", marginTop: 16, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingVertical: 5 },
    fact: { width: "33.333%", paddingVertical: 7, paddingHorizontal: 14 },
    factLabel: { fontSize: 8, color: C.muted },
    factValue: { fontSize: 10, fontWeight: 600, color: C.ink, marginTop: 1 },
    // Sections
    section: { marginTop: 24 },
    sectionTitle: { fontSize: 15, fontWeight: 700, color: C.ink, lineHeight: 1.25, marginBottom: 10 },
    // Batches table
    tr: { flexDirection: "row", backgroundColor: C.card, borderBottomWidth: 1, borderLeftWidth: 1, borderRightWidth: 1, borderColor: C.line },
    trHead: { backgroundColor: "#1F1F1F", borderTopWidth: 1, borderTopLeftRadius: 8, borderTopRightRadius: 8 },
    trLast: { borderBottomLeftRadius: 8, borderBottomRightRadius: 8 },
    th: { fontSize: 8.5, fontWeight: 600, color: C.muted, paddingVertical: 7, paddingHorizontal: 11 },
    td: { fontSize: 9, color: C.ink, paddingVertical: 7, paddingHorizontal: 11 },
    colDate: { width: "26%" },
    colPickup: { width: "38%" },
    colTime: { width: "16%" },
    colPrice: { width: "20%", textAlign: "right" },
    tableNote: { fontSize: 8, color: C.muted, marginTop: 6 },
    nightTag: { fontSize: 8, color: C.amber, fontWeight: 600, marginTop: 2 },
    tripOn: { fontSize: 8, color: C.muted, marginTop: 1 },
    // Itinerary
    day: { marginBottom: 10, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingVertical: 13, paddingHorizontal: 15 },
    dayLabel: { alignSelf: "flex-start", fontSize: 9, lineHeight: 1.2, fontWeight: 700, color: "#FFFFFF", borderWidth: 1, borderColor: "#5A5A5A", borderRadius: 10, paddingTop: 4, paddingBottom: 3, paddingHorizontal: 10 },
    dayLabelNight: { color: C.amber, backgroundColor: C.amberCard, borderColor: C.amberLine },
    dayTitle: { fontSize: 12, fontWeight: 700, color: C.ink, marginTop: 8, lineHeight: 1.3 },
    steps: { marginTop: 5 },
    step: { flexDirection: "row", paddingVertical: 2.5 },
    stepTime: { width: 62, fontSize: 9, fontWeight: 700, color: C.amber },
    stepText: { flex: 1, fontSize: 9.4, color: C.body },
    stepHeading: { fontSize: 9.4, fontWeight: 700, color: C.ink, marginTop: 5, marginBottom: 1 },
    dayNote: { marginTop: 9, borderRadius: 7, borderWidth: 1, borderColor: C.amberLine, backgroundColor: C.amberCard, paddingVertical: 6, paddingHorizontal: 10, fontSize: 9, color: C.body },
    dayNoteLabel: { fontWeight: 700, color: C.amber },
    // Lists
    noteCard: { borderWidth: 1, borderColor: C.amberLine, backgroundColor: C.amberCard, borderRadius: 10, paddingTop: 12, paddingBottom: 8, paddingHorizontal: 14 },
    twoCol: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
    col: { flex: 1 },
    listCard: { backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingTop: 12, paddingBottom: 9, paddingHorizontal: 14 },
    listCardTitle: { fontSize: 10.5, fontWeight: 700, marginBottom: 7 },
    bulletRow: { flexDirection: "row", marginBottom: 4 },
    bulletDot: { width: 4.5, height: 4.5, borderRadius: 2.25, marginTop: 4.6, marginRight: 8 },
    bulletText: { flex: 1, fontSize: 9.4, color: C.body },
    bulletHeading: { fontSize: 9.6, fontWeight: 700, color: C.ink, marginTop: 4, marginBottom: 3 },
    // Photos
    photos: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
    photo: { width: 169, height: 113, objectFit: "cover", borderRadius: 8 },
    // Contact card
    contact: { marginTop: 26, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 18, flexDirection: "row", gap: 16, alignItems: "center" },
    contactLeft: { flex: 1 },
    contactTitle: { fontSize: 17, fontWeight: 700, color: "#FFFFFF", lineHeight: 1.25 },
    contactText: { fontSize: 9.4, color: C.body, marginTop: 4, marginBottom: 8 },
    contactRow: { flexDirection: "row", marginTop: 3 },
    contactKey: { width: 58, fontSize: 9, color: C.muted },
    contactVal: { flex: 1, fontSize: 9, color: "#FFFFFF", textDecoration: "none" },
    qrWrap: { alignItems: "center" },
    qr: { width: 100, height: 100, backgroundColor: "#FFFFFF", borderRadius: 8, padding: 4 },
    qrText: { fontSize: 8.5, color: C.muted, marginTop: 6 },
    // Footer
    footer: { position: "absolute", left: 36, right: 36, top: 808, flexDirection: "row", justifyContent: "space-between", borderTopWidth: 1, borderColor: C.line, paddingTop: 7, fontSize: 8, color: C.muted },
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
                <Text style={s.sectionTitle}>{title}</Text>
                {first}
            </View>
            {rest}
        </View>
    );
}

const isHeading = (item) => Boolean(typeof item === "object" && item?.heading);

/** Bullet rows (returned as an array so Section can keep the first one with its title). */
function bullets(items, color = C.amber) {
    const row = (item, key) => (
        <View key={key} style={s.bulletRow} wrap={false}>
            <View style={[s.bulletDot, { backgroundColor: color }]} />
            <Text style={s.bulletText}>{typeof item === "object" ? item.text : item}</Text>
        </View>
    );
    return items.map((item, index) => {
        if (!isHeading(item)) return index > 0 && isHeading(items[index - 1]) ? null : row(item, index);
        // A small heading is never left alone at the bottom of a page.
        const next = items[index + 1];
        return (
            <View key={index} wrap={false}>
                <Text style={s.bulletHeading}>{item.text}</Text>
                {next && !isHeading(next) ? row(next, "first") : null}
            </View>
        );
    }).filter(Boolean);
}

/** About how many lines a day takes: a day that fits on half a page is not cut in two. */
const dayLines = (day) => 4
    + day.steps.reduce((sum, step) => sum + Math.ceil(step.text.length / 90) + 0.3, 0)
    + day.note.split("\n").reduce((sum, line) => sum + Math.ceil(line.length / 95), 0);

export default function EventPdfDocument({ data }) {
    const {
        title, location, description, chips, facts, price, nextBatch, batches, discount,
        itinerary, note, highlights, included, excluded, thingsToCarry, safety, cancellation, fitness,
        images, titleArt, logo, qr, eventUrl, whatsappUrl, phone, email, address,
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
                    <View style={s.heroTop}>
                        {logo ? <Image src={logo} style={s.logo} /> : <Text style={{ color: "#FFFFFF", fontWeight: 700 }}>LIVING THE ADVENTURE</Text>}
                        <Text style={s.guideTag}>Trip guide</Text>
                    </View>
                    <View style={s.heroText}>
                        {titleArt
                            ? <Image src={titleArt.src} style={{ width: titleArt.width, height: titleArt.height }} />
                            : <Text style={s.title}>{title}</Text>}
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
                            <Text style={s.priceLabel}>Next pickup</Text>
                            <Text style={s.priceSmall}>{nextBatch || "To be announced"}</Text>
                            <Link src={eventUrl} style={s.button}>{price ? "Book online" : "See the trip"}</Link>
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
                        <Section title="Dates and pickup points">
                            {batches.map((row, index) => (
                                <View key={index} wrap={false}>
                                    {index === 0 && (
                                        <View style={[s.tr, s.trHead]}>
                                            <Text style={[s.th, s.colDate]}>Pickup date</Text>
                                            <Text style={[s.th, s.colPickup]}>Pickup point</Text>
                                            <Text style={[s.th, s.colTime]}>Time</Text>
                                            <Text style={[s.th, s.colPrice]}>Price / person</Text>
                                        </View>
                                    )}
                                    <View style={index === batches.length - 1 ? [s.tr, s.trLast] : s.tr}>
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
                        <Section title="Tour itinerary">
                            {itinerary.map((day, index) => (
                                <View key={index} style={s.day} wrap={dayLines(day) > 32}>
                                    <Text style={/^Night/.test(day.label) ? [s.dayLabel, s.dayLabelNight] : s.dayLabel}>{day.label}</Text>
                                    {day.title ? <Text style={s.dayTitle}>{day.title}</Text> : null}
                                    {day.steps.length > 0 && (
                                        <View style={s.steps}>
                                            {day.steps.map((step, stepIndex) => (
                                                step.heading
                                                    ? <Text key={stepIndex} style={s.stepHeading} minPresenceAhead={14}>{step.text}</Text>
                                                    : (
                                                        <View key={stepIndex} style={s.step} wrap={false}>
                                                            {/* Days without any times use the full width. */}
                                                            {day.steps.some((item) => item.time) && <Text style={s.stepTime}>{step.time}</Text>}
                                                            <Text style={s.stepText}>{step.text}</Text>
                                                        </View>
                                                    )
                                            ))}
                                        </View>
                                    )}
                                    {day.note ? <Text style={s.dayNote}><Text style={s.dayNoteLabel}>Note: </Text>{day.note}</Text> : null}
                                </View>
                            ))}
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

                    {/* First of the "Good to know" parts, like on the website. */}
                    {note.length > 0 && (
                        <Section title="Please note">
                            <View style={s.noteCard}>{bullets(note)}</View>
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
                            <Text style={s.contactTitle}>Book your spot online</Text>
                            <Text style={s.contactText}>Pick your date and pickup point, then pay securely on our website.</Text>
                            <View style={s.contactRow}><Text style={s.contactKey}>Website</Text><Link src={eventUrl} style={s.contactVal}>{eventUrl.replace(/^https:\/\//, "")}</Link></View>
                            <View style={s.contactRow}><Text style={s.contactKey}>WhatsApp</Text><Link src={whatsappUrl} style={s.contactVal}>{phone}</Link></View>
                            <View style={s.contactRow}><Text style={s.contactKey}>Email</Text><Link src={`mailto:${email}`} style={s.contactVal}>{email}</Link></View>
                            <View style={s.contactRow}><Text style={s.contactKey}>Address</Text><Text style={[s.contactVal, { color: C.body }]}>{address}</Text></View>
                        </View>
                        {qr && (
                            <View style={s.qrWrap}>
                                <Image src={qr} style={s.qr} />
                                <Text style={s.qrText}>Scan to book</Text>
                            </View>
                        )}
                    </View>
                </View>
            </Page>
        </Document>
    );
}
