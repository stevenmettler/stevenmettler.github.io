import Link from "next/link";
import { Archivo, Newsreader } from "next/font/google";
import { getPublishedPosts } from "@/lib/posts";
import { HeroPlate, WorkPlate, type Glyph } from "./engraved-plate";
import styles from "./home.module.css";

export const dynamic = "force-dynamic";

const newsreader = Newsreader({
  subsets: ["latin"],
  axes: ["opsz"],
  variable: "--font-newsreader",
});

const archivo = Archivo({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--font-archivo",
});

type Work = {
  title: string;
  description: string;
  glyph: Glyph;
  /** Omitted for tools that are private to me. */
  href?: string;
};

const WORKS: Work[] = [
  { title: "Reader", description: "Strips any article down to its text.", glyph: "book", href: "/reader" },
  { title: "Hours", description: "Counts the hours I mean to spend, and the ones I did.", glyph: "hourglass" },
  { title: "Catacombs", description: "A tiny turn-based roguelike.", glyph: "arch", href: "/games/catacombs" },
  { title: "Freefall", description: "Dodge the ledges on the long way down.", glyph: "fall", href: "/games/freefall" },
  {
    title: "JSON prettifier",
    description: "A wall of JSON in, something readable out.",
    glyph: "braces",
    href: "/projects/json-prettifier",
  },
];

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12-02" -> { serial: "12.26", day: "2 Dec" } */
function postDate(isoDate: string) {
  const [year, month, day] = isoDate.split("-");
  return {
    serial: `${month}.${year.slice(2)}`,
    day: `${Number(day)} ${MONTHS[Number(month) - 1]}`,
  };
}

export default async function Home() {
  const posts = await getPublishedPosts();
  const fontFamily = newsreader.style.fontFamily;

  return (
    <div className={`${styles.root} ${newsreader.variable} ${archivo.variable}`}>
      <div className={styles.page}>
        <HeroPlate name="Steven Mettler" fontFamily={fontFamily}>
          <h1 className={styles.visuallyHidden}>Steven Mettler</h1>
          <div className={`${styles.corner} ${styles.tr} ${styles.lab}`}>
            <nav className={styles.nav} aria-label="Main">
              <a href="#works">Works</a>
              <a href="#journal">Journal</a>
              <a href="#letters">Letters</a>
            </nav>
          </div>
          <div className={`${styles.corner} ${styles.bl} ${styles.lab}`}>
            <span>Software, games, writing</span>
          </div>
        </HeroPlate>

        <section className={`${styles.row} ${styles.first}`} aria-label="About">
          <div className={`${styles.lab} ${styles.rowLabel}`}>About</div>
          <div>
            <p className={styles.lede}>Software engineer at Capital&nbsp;One.</p>
            <p>Father, husband, maker</p>
          </div>
        </section>

        <div className={`${styles.worksHead} ${styles.lab}`} id="works">
          <span>Works</span>
          <span>{WORKS.length} plates</span>
        </div>
        <div className={styles.works}>
          {WORKS.map((work, i) => {
            const body = (
              <>
                <div className={styles.workPlate}>
                  <WorkPlate glyph={work.glyph} index={i} fontFamily={fontFamily} />
                </div>
                <div className={styles.workTitle}>
                  <b>{work.title}</b>
                  <span className={`${styles.lab} ${styles.serial}`}>{String(i + 1).padStart(2, "0")}</span>
                </div>
                <p>
                  {work.description}
                  {work.href ? null : <span className={`${styles.lab} ${styles.private}`}>Private</span>}
                </p>
              </>
            );
            return work.href ? (
              <Link key={work.title} href={work.href} className={styles.work}>
                {body}
              </Link>
            ) : (
              <div key={work.title} className={styles.work}>
                {body}
              </div>
            );
          })}
        </div>

        <section className={styles.row} id="journal" aria-label="Journal">
          <div className={`${styles.lab} ${styles.rowLabel}`}>Journal</div>
          {posts.length === 0 ? (
            <p className={styles.empty}>Nothing published yet.</p>
          ) : (
            <ul className={styles.journal}>
              {posts.map((post) => {
                const { serial, day } = postDate(post.date);
                return (
                  <li key={post.slug}>
                    <Link href={`/blog/${post.slug}`}>
                      <span className={`${styles.lab} ${styles.serial}`}>{serial}</span>
                      <span className={styles.postTitle}>{post.title}</span>
                      <span className={`${styles.lab} ${styles.postDay}`}>{day}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className={styles.row} id="letters" aria-label="Letters">
          <div className={`${styles.lab} ${styles.rowLabel}`}>Letters</div>
          <div className={`${styles.links} ${styles.lab}`}>
            <a href="mailto:steven.e.mettler@gmail.com">Email</a>
            <a href="/MettlerResume2026.pdf">Resume</a>
            <a href="https://github.com/stevenmettler">GitHub</a>
            <a href="/feed.xml">RSS</a>
            <Link href="/guestbook">Sign the guestbook</Link>
          </div>
        </section>

        <footer className={`${styles.footer} ${styles.lab}`}>&copy; 2026 Steven Mettler</footer>
      </div>
    </div>
  );
}
