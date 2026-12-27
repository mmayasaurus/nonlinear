use super::Region;

#[test]
fn a_region_is_two_letters_or_three_digits() {
    for good in ["US", "AT", "GB", "419", "001"] {
        assert_eq!(Region::of(good).unwrap().as_str(), good);
    }
    // The page puts it behind `en-`, and that is written in capitals.
    assert_eq!(Region::of("at").unwrap().as_str(), "AT");
    for bad in [
        "",
        "U",
        "USA",
        "U1",
        "1U",
        "12",
        "4190",
        "U ",
        " US",
        "US\n",
        "US\0",
        "\"\"",
        "';",
        // Two letters and three digits for whoever reads them, but not for a language tag.
        "ÖS",
        "ＵＳ",
        "ß",
        "٤١٩",
        "ﬁ",
        "en_US",
        "US'); alert(1)//",
        "</script>",
    ] {
        assert_eq!(Region::of(bad), None, "{bad:?}");
    }
}
