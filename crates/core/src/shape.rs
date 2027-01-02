//! The shape of a database: its tables, its indexes and its guards.
//!
//! The number in a database says how many table files it has had. It doesn't say that they were
//! the same files as here: before 2026-12-30 they were changed in place. So a start
//! compares two things before it writes anything. All that the files make has to be in the
//! database, as they make it. And the database has a note of what the files made that built it,
//! a short mark. What somebody else put in there as well is theirs, and no reason to refuse it.
//!
//! Each file has its line in `FROZEN`. A test fails if one of them is changed: every change is a
//! new numbered file.

use std::collections::BTreeMap;
use std::sync::OnceLock;

use nonlinear_wire::hex;
use rusqlite::{Connection, OptionalExtension, params};
use rusqlite_migration::Migrations;
use sha2::{Digest, Sha256};

use crate::CoreError;
use crate::store::MIGRATIONS;
use crate::table_files::TableFile;

/// Where a database keeps the mark of the files that built it.
const MARK: &str = "shape";

/// For each released step in order, the SHA-256 of the SQL file (including starting data)
/// and the mark of the shape after all steps through this one (including their Rust parts).
/// For a new file, append `("", "")`, run `cargo test -p nonlinear-core --lib
/// a_frozen_table_file_never_changes` and copy the pair on the left into that line.
#[cfg(test)]
const FROZEN: &[(&str, &str)] = &[
    (
        "7a5ebe342c968a10fc4f43f21946f8bede222ba4e800fcaaaab5889d41776917",
        "03b2e94406cb24dd8ce62e6bf0377473298710e0d8e6e5fa8d9fc4083824b7fd",
    ),
    (
        "80faef027ea5dceb00039839503ee1578b48fc6a500701cfd27273dedfd1a61e",
        "00345cc3f4f6e36dc359a5e3959b21a9a0e852f4d6caff77baf4e49fe846f114",
    ),
    (
        "73d51be04086ef90315586934dcf49b3b188b8e1c303220cfb63b6fc0bd55a48",
        "94909f29cd60335be1b3cdb2e4ff29a8dfed483f326afd70ef06762cd5b36ee0",
    ),
    (
        "46e7bf547a18db81aadef63c01c443653ec3ae67b571050c34e74db247372545",
        "967d3e4d021dcdc94b54545f7c1ad4e48a26e77faf2b3e7f91b60af9cf3ae776",
    ),
    (
        "6ac885c35ce6646e619a373d534d5c32a65eb7108cf94d84d73c28095ce63703",
        "75235423212638d9b6d0cffefdd5ab74f80c85a0584b251ba6fe2bf5ee36d22d",
    ),
    (
        "3fe47dc75f68f96aa9cb7752322e81b5dd3e44d3c352952a3aa17acf2e91e331",
        "a16e09c451de41a5fded86d3c5e4245724910efb1f95165b20115832380ff977",
    ),
    (
        "7fc8dcead6ff3d7164b2c0b4b81b382927b7f4c22f525e7958ef0651ce5df96d",
        "913b6b3b1b53cb3cbf32b288ef63b83a619ee38a321949b447164e3a3414e57b",
    ),
    (
        "b0dfb050c946ef600011c7323bf425a6dc25525aa192275c2535682b5ffa3c9e",
        "93182d6a26633cc8cb5fdd0e5a82a1ee34d40ec652f546a7b88a744c99bc02fa",
    ),
    (
        "7def15cfc996294bfb4cd6cff5d9fd5900ce1340ce0377ac1e342d029a1d6140",
        "2dc5197c0fa3ed9803f24422d2c6a1e6d2acc377924c8d404af943316d461304",
    ),
    (
        "224432b3f5ede15898426743cbfa88ad13aa050d7b42989ef4b6d6faeba0d542",
        "7a4081c48b6eb5f0cb24d679fc1b20a8c670132446841aca961947d10efa1304",
    ),
    (
        "55e422bda07cd7af9bf68371952c934f253f9b9aa8a354f111f62735e677a4bf",
        "0efb5907d5e10fb382112b47cfe35d348ba9d987227e21c3aefce3307690b098",
    ),
    (
        "e6340f76613c1ab17e189ce91f67008a0daa69897db5db06bbab6ee731ce65a1",
        "527db4fd00218d36c44fe554e6026ba6ff0af13a28fdcd3feab9f9fee6a12a70",
    ),
    (
        "32ca1719d80053f8ef1cefede3e340952e0cbd509026e25eb0545685568bda26",
        "56f48f83cdff7e3e317910f07aa7619bb6831484ba851dc04988b505cd5a4299",
    ),
    (
        "d9713d66729484abd902562bec789ed6249c3647b7a39ec59bd90d702a0873a2",
        "79a0296c9eda841de283ebc9186aabf4d186b7a724325c4ed7002d628c39ece5",
    ),
    (
        "cc992422d152fee4ba28ebe8aabd321defa3d5b79e05be7345d89a56c9cfecaa",
        "8df48a120c3f9cf35f7dc8ee2eaada367fc10a3d23dc309d4f2a528d5a9d4f1d",
    ),
    (
        "bc882dbf001c5ba2ab3540f7b164b76de0c303ab2d98bd96124ca6e14f603c09",
        "8e6d0b22928cc702b5aa88578b9b323386e3714904dbcfc43e26aa6adb11f557",
    ),
    (
        "c381de62da1e6db19187ac7e19a05447d0822ac6e51ec639931d5d039ff27a5b",
        "54757e14fa7b48df784e530613ccc9c89a7c9b8dc4379d4c0526e2120dcc07f0",
    ),
    (
        "a1f2dfe0b535ae4968e5252ea0051cb2949dc0ac7c48bb3bb14353fd7350a155",
        "2dfaee0998425a5b457c2bc361c8f004912e24eb099a93ae91b08797a0a85a02",
    ),
    (
        "669ee04e136acb57c342c0435377566e8456e90336a59b8e264c361100cd5382",
        "0fb10928d14e6b77f45c94e5b1702db8caf32d9149f2440f75000d80a01825c4",
    ),
    (
        "d957507df22756071e5ce132e8f0faf197b7df7fb2362c75f67c8459ab635781",
        "6341f8cfb71862147cd80e63bd664535e5ef20418499c5ee4fb2ba5d1855a3b1",
    ),
    (
        "13c97297c655a0ad9394fb75e13d8f00bbeaa327fcdc262bbfcd3760bb4e87ad",
        "6b756a5f99673cffc5eebd893beca2b5ead5fdc89f39b2681caacc7f182789dd",
    ),
    (
        "c6fd6bf89a5f034ce9643793df2d67a0dd20166b5c7997eeffb36c831f861123",
        "09703fa5fd82a680148b6244c91c03582820b2c3ca25275f3d69e47189923d5e",
    ),
    (
        "9db912457cf5e48051873ba5ae91cb18746f75798c43e3437ed80de0b5d487d5",
        "f6da59c383a7d49836c65a66a27e1678f8439f4b9ecbf9a56d851eb54e3e1f48",
    ),
    (
        "97f5830658ac6ada4565aa72624ba78c061f5a204a6855fd59fbe0ccfaae1a2c",
        "b4516c5a3095dbdf0b9ed1c82bf5564d2149ae9bffcc7317d8c629bc14ba5d81",
    ),
    (
        "cd014109974ad05b2f0992750f917f07ce5be070835eed67ab6cda9b9364ae79",
        "62fe505bbc0587ce2901cc4daa18f133831c20c6c1be0508bb1ea7e2fbef9187",
    ),
    (
        "bfcc076a9ac62487b629d212d6d69a3f545957356eb2fbb017a608b9eeb63a8a",
        "e4aff90af15920b8fb83b5d67d26f864837db39261f54de85dfaa07b5ef86574",
    ),
    (
        "d93a957d6c0a1d7cfb580146cf16f9dec5be46c97c1413792f25a33d2671bb1f",
        "8a21319958053de0c1300ab7fc037a951e53efdd34c4f4d828ed5865222f0f37",
    ),
    (
        "204d6403cb8a8ae9bd7efb4e8426cccd327a3ba46b6e2940462288814fa5a8e3",
        "b5253c8f19ca600df39c9992158f63da50029ddb1b52ea4ff81366a92d8adb42",
    ),
    (
        "9f77896172ef8f7286d25aef00cb84485658eed5dc44c2233d07b5447bfbcd6d",
        "dbae25c7553541899f5c6bc3ea060678fb74371d58390a6a9cfe9e9155d72a5a",
    ),
    (
        "16cd51d3866deafb6327e1b183e4f86fc3033714ba781ae5ecafdbe20d0cbccd",
        "5b5b3d7d3fb71356e203708f530e62ce008e81c8f4206e57e25ecfc0dc1b6579",
    ),
    (
        "47b614f68b9d9c98b4709b3a1cae7c83091cf088d93c40ccc8ac6fe83618bc8c",
        "bd803784bd44d1408f78380c47089b253ea5125fa1e9ae668f736d846fae9b04",
    ),
    (
        "7146eae74cd67292908589643fd60726ff9a4a627adea5e4908c19a5a3899bb4",
        "60ed7a25d9abbbf1dbe05986b787d620740602fa00708f94c7777486ae5b4bc6",
    ),
    (
        "bd7ab66682e5e0c66661f1a3f297ca07b06098ca1ee93bd33b7efc46161c6169",
        "644fea281af01a1ac344a70b79d53662b62d54c9195c28cf76d255cfc141163e",
    ),
    (
        "9b0a4d832e3e6fff67f142bb5a25be755165800f44a332dcdd9717394850eeb2",
        "c11791b4b9ef8015f6c725bb6f41851e76da2848736f55e5f5be24e6bd24b9b7",
    ),
    (
        "62bf089a9923594187d2b0b05aeb269d23ac6b5c54e5b443ac7b356750af121b",
        "7e544481f877be4fad6ee0ff868b07abf9273d8f57adc271bf862f61dbb8e1fc",
    ),
    (
        "58e1d3f9e972b8dd11987ec586c31f07374e030ef45a5d429942f2a31d3c1b1a",
        "eb9e639573114e75bfab1bf6960044c969b673de42a2b13c346dcb6d22509a9c",
    ),
    (
        "e5863d55ab4013e68a012102943b859f1b3cf3118355af249aa847517caf0f45",
        "e37e2ba8da5032679090c11e6cf9765d090f1247624b0307f53cdbef1d30547c",
    ),
    (
        "07d878b383e17b7b5e1b377e4988ddba167d91727749823978c7dad9ac95c2bd",
        "959c289b7c7756e1690f4bbfc250e3031289bd52bfe35e0e136c7e5cd0252d75",
    ),
    (
        "2caede0411631d50a0d9d9a077ce27df9e94fc4b3bf78579210647c7477d2e23",
        "9be3742b9f83af85ee47ad8562295c017eb171147e9f2057993ad15ad9042180",
    ),
    (
        "602ae826ce7755a0d4386944ebd081a2489650e07210233c7dfe324bb122ea86",
        "470ec85a44fdb7469d72ffc26f91488f497008cd64c8852f15a1bedfd44e3cdb",
    ),
    (
        "8c75c37a89de76590c2b02aea35cd40f971c1d74c90d6378c874fe20bc455f45",
        "859f65ae60bb90226b0e3f7c70296b13288d8c21ddc262926fa85ced9987bcbc",
    ),
    (
        "8d7591aa29c04a0839e4af464a4e57e1e7c359d951c8bd42937722897bc43216",
        "c4eed90dad6aef26e265f4d677a679c6b44e91d0859153eeff9d2831543487b2",
    ),
    (
        "0ac0c780d1066d07dc251ec551d015f7d7754896acafc68eec287d2848e2e0f9",
        "d0d699a68c5a2a4aab0ad55431927dc6be7e6a0d05610cf39897c5897e86e29c",
    ),
    (
        "015fdc6c550779c130627eb4c66d0a8f9d254d75f6eae0f2c7fa8cc3fef1a3eb",
        "516bed1eba92722422a1bf90135282e181c9ab67c08db2d9ddf3a49981ce59b9",
    ),
    (
        "31dd8df57700e983fc9f6a3e932c5b2f422f5e2bebef0adb343107be6280a89d",
        "a4d0a33aeeb8bdd84ff016d1ab8ee6b4898c18c5f7e0d28594b9947972a8137c",
    ),
    (
        "40c6d7763dc6e01c6418ab678405090664f2971443d7b1e665e3b6564da278ea",
        "508be69164b22c671e2935aabf79f1ebb04d15ed2497215b97397112e1e250b6",
    ),
];

/// Everything in a database by its kind and its name, with the words that made it.
#[derive(Debug, Clone, PartialEq, Eq)]
struct Shape(BTreeMap<(String, String), String>);

impl Shape {
    fn of(conn: &Connection) -> rusqlite::Result<Shape> {
        // Without what SQLite makes for itself. Its version decides how that looks.
        let mut statement = conn.prepare(
            "SELECT type, name, sql FROM sqlite_schema
             WHERE sql IS NOT NULL AND substr(name, 1, 7) <> 'sqlite_'
                 AND name NOT IN (SELECT name FROM pragma_table_list WHERE type = 'shadow')",
        )?;
        let all = statement.query_map([], |r| {
            let sql: String = r.get(2)?;
            Ok(((r.get(0)?, r.get(1)?), without_comments(&sql)))
        })?;
        Ok(Shape(all.collect::<Result<_, _>>()?))
    }

    /// What a database is like after each of these steps. They are made in memory for that, so
    /// a step in Rust may do nothing but use the connection that it is given.
    fn after_each(steps: &[TableFile]) -> Result<Vec<Shape>, CoreError> {
        let mut conn = Connection::open_in_memory()?;
        // A step that rebuilds a table needs the same rules here as on disk.
        conn.pragma_update(None, "foreign_keys", false)?;
        let migrations = Migrations::from_iter(steps.iter().map(TableFile::step));
        let mut shapes = Vec::new();
        for version in 1..=steps.len() {
            migrations.to_version(&mut conn, version)?;
            shapes.push(Shape::of(&conn)?);
        }
        Ok(shapes)
    }

    /// Whether all that belongs into a database of the other shape is in this one, as it is there.
    fn has_all_of(&self, wanted: &Shape) -> bool {
        let mut all = wanted.0.iter();
        all.all(|(what, sql)| self.0.get(what) == Some(sql))
    }

    fn mark(&self) -> String {
        let mut hash = Sha256::new();
        for ((kind, name), sql) in &self.0 {
            for part in [kind, name, sql] {
                hash.update(part);
                hash.update([0]);
            }
        }
        hex(&hash.finalize())
    }
}

/// What a database is like after the first so many of these steps.
fn wanted(version: usize, steps: &[TableFile]) -> Result<Option<Shape>, CoreError> {
    // Making them takes longer than looking at them.
    static OURS: OnceLock<Vec<Shape>> = OnceLock::new();
    let had = &steps[..version.min(steps.len())];
    let ours = had.len() <= MIGRATIONS.len()
        && had
            .iter()
            .zip(MIGRATIONS)
            .all(|(one, our)| one.is_the_same(our));
    if !ours {
        return Ok(Shape::after_each(had)?.pop());
    }
    let ours = match OURS.get() {
        Some(ours) => ours,
        None => {
            let made = Shape::after_each(MIGRATIONS)?;
            OURS.get_or_init(|| made)
        }
    };
    Ok(had.len().checked_sub(1).map(|last| ours[last].clone()))
}

/// The mark that a database has of the files that built it. One from before there was such a
/// mark has none.
fn noted(conn: &Connection) -> rusqlite::Result<Option<String>> {
    let sql = "SELECT value FROM settings WHERE key = ?1";
    conn.query_row(sql, [MARK], |r| r.get(0)).optional()
}

/// Whether the database that `conn` has open is what the first so many of these steps make.
pub(crate) fn is_as_made(
    conn: &Connection,
    version: usize,
    steps: &[TableFile],
) -> Result<bool, CoreError> {
    let Some(wanted) = wanted(version, steps)? else {
        return Ok(Shape::of(conn)?.0.is_empty());
    };
    if !Shape::of(conn)?.has_all_of(&wanted) {
        return Ok(false);
    }
    Ok(noted(conn)?.is_none_or(|mark| mark == wanted.mark()))
}

/// The mark of a database that has had all of these steps. None if there are none.
pub(crate) fn mark_after(steps: &[TableFile]) -> Result<Option<String>, CoreError> {
    Ok(wanted(steps.len(), steps)?.map(|shape| shape.mark()))
}

/// Gives a database this mark. If it has it already, nothing is written.
pub(crate) fn note(conn: &Connection, mark: &Option<String>) -> rusqlite::Result<()> {
    if mark.is_some() && noted(conn)? != *mark {
        conn.execute(
            "INSERT OR REPLACE INTO settings(key, value) VALUES(?1, ?2)",
            params![MARK, mark],
        )?;
    }
    Ok(())
}

/// The words that made something, as SQLite reads them: without comments, and with a space
/// only where two words or two texts would run together. What is in quotes stays as it is.
fn without_comments(sql: &str) -> String {
    let is_word = |c: char| c.is_alphanumeric() || c == '_';
    // Two texts right behind each other are one, with a quote in it.
    let run_together = |before: char, c: char| {
        is_word(before) && is_word(c) || before == c && matches!(c, '\'' | '"' | '`')
    };
    let mut plain = String::new();
    let mut left = sql.chars().peekable();
    // Whether something was left out right before.
    let mut gap = false;
    while let Some(c) = left.next() {
        match (c, left.peek()) {
            ('-', Some('-')) => {
                left.by_ref().find(|c| *c == '\n');
                gap = true;
            }
            ('/', Some('*')) => {
                left.next();
                let mut before = ' ';
                left.by_ref()
                    .find(|c| std::mem::replace(&mut before, *c) == '*' && *c == '/');
                gap = true;
            }
            (c, _) if c.is_whitespace() => gap = true,
            _ => {
                if gap
                    && plain
                        .chars()
                        .next_back()
                        .is_some_and(|before| run_together(before, c))
                {
                    plain.push(' ');
                }
                gap = false;
                plain.push(c);
                let end = match c {
                    '\'' | '"' | '`' => c,
                    '[' => ']',
                    _ => continue,
                };
                // A quote that is doubled ends one text and begins the next.
                for c in left.by_ref() {
                    plain.push(c);
                    if c == end {
                        break;
                    }
                }
            }
        }
    }
    plain
}

#[cfg(test)]
#[path = "shape_tests.rs"]
mod shape_tests;
