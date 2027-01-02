# Who could attack the browser for agents, and how

Task 2 of [Watching agents](../superpowers/plans/2026-12-29-watching-agents.md). What was seen is in [the trial](watching-trial.md).

**As of 2027-01-01 only the gate is built, and nothing starts it.** No page can be opened. So a line is pinned only where a test of `crates/server/tests/gate.rs` stands. "Task 4", "3b", "5" or "6" is who has to build and pin it. **Open** is not stopped by anything. **Needs a real browser** is a thing that no test of the gate alone can show.

Somebody who didn't write it has looked for ways around it twice, and found seven and then four. They are closed and stand below like the rest.

Two walls hold a page away from this Mac, and they don't overlap: a **name** goes to the gate, and an address written as a **number** goes past every gate, so WebKit's list has to hold it.

| Who attacks, and how | What stops it | Checked where | Pinned by |
|---|---|---|---|
| **Past the gate** | | | |
| A page loads `http://127.0.0.1`, or a device by its number | WebKit's list refuses every number and `localhost`. Without it nothing loads | The view | Task 4 |
| A page calls by WebRTC or WebTransport | Both are switched off. If a macOS doesn't know a switch, the Browser says so first | The view | Task 4 |
| WebKit connects or fetches ahead of time | Three switches are off. Fetching ahead was never seen to begin | The view | Task 4 |
| WebKit looks a name up beside the gate, and the network learns which websites are open | Not known whether it does. Nothing gets in that way | | Task 4 tries it |
| A website offers HTTP/3 (`Alt-Svc`, or a record of its name), which goes without connections and so can't go by the gate | Not known whether WebKit tries it behind a gate. The trial offered none | | **Needs a real browser:** Task 4 |
| A video is loaded by another part of the Mac, past the gate | In the trial all kinds of loading by a name went through the gate, and a film and a list of films (`m3u8`) were among them. By a number they go past it, and the list holds them | The view | Task 4. Films from a real website: **needs a real browser** |
| The view gets its gate too late, or the gate is gone | The gate comes before the first page. WebKit doesn't go around a gate that is gone (seen) | The view | Task 4 |
| **At the gate: a name that leads home** | | | |
| A public name leads to this Mac, its network, or this Mac's own public address | The gate looks the name up itself, and looks at each address right before it connects | `gate.rs`, `look_at` | `a_public_name_that_leads_home_isnt_followed` |
| The name changes its address between the look and the call | It connects to the address that it looked at, and asks nobody again | `gate.rs`, `direct` | `a_name_that_changes_its_address_reaches_only_the_first` |
| The address is written in an old way, or hidden in a newer one | All forms are turned into one before the look | `address.rs`, `plain` | `every_way_to_write_this_mac_counts_as_this_mac` |
| A name leads to where clouds hand out their sign-ins | Nine addresses stay closed, whatever the owner allows. **Open:** one that isn't on the list, outside of the known networks | `address.rs` | `with_the_tick_a_websites_own_gate_reaches_the_network` |
| **A name leads to the public IPv4 address of the owner's router.** Each website knows it, and many routers answer on it from inside, some with their own settings page | Nothing. For the gate it is an address like any other. What could be done is below | | **Open, and the most important one** |
| A name leads to another part of the home with public IPv6 addresses, or to a company's computers with public numbers behind a VPN | Nothing. Only what stands in the same network as this Mac is known to be near | `address.rs`, `place` | **Open** |
| A network that has only the newer addresses puts the older ones into a range of its own, and a name leads home that way | Only the range that is the same everywhere (`64:ff9b::`) is read | `address.rs`, `plain` | **Open** for a range of its own |
| A page reaches Nonlinear itself, or another gate | Its ports are closed to every gate. **Whoever listens at a port has to say so with `Ours::hold`** | `gate.rs`, `look_at` | `no_gate_of_any_kind_reaches_nonlinear`; holding the real ports: Task 4 |
| A page reaches a helper of Nonlinear that listens at a port of its own, such as `llama-server` or `carrier` | For the web, nothing on this Mac is reachable. For an app under work only the ports of its own copy are. So it takes a yes of the owner for that very port, unless the helper's port is held, too | | **Open** until Task 4 holds them |
| A yes for one address is used for another one or another port | The port has to fit, and the host as the page wrote it: the number itself, the allowed name, or `localhost` for this Mac | `gate.rs`, `is_named` | `a_yes_to_one_port_of_this_mac_opens_no_other` |
| A stranger's name is a website first and then leads to what the owner allowed. For WebKit it is still the same page, so it could read the app or the device | The same. That an allowed address stands behind a name counts for nothing. A name that ends in `localhost` never means a website | `gate.rs`, `is_named`, `look_at` | `a_strangers_name_never_becomes_what_the_owner_allowed` |
| The allowed name itself begins to lead to another device, or to a website first and then to the device | Nothing, as long as it stays in the network. For a name that only the network knows, it takes somebody who stands in it. For a public name, whoever runs its DNS can do it from anywhere | `gate.rs`, `is_named` | **Open** |
| A website that has the tick "It may load from my own network", or anything that it loads from elsewhere, turns to a device | That is what the tick allows, and its words have to say so | `gate.rs`, `look_at` | **Open** by choice; the words: Task 3b |
| A device says that its name means this Mac | A yes for a name in the network never leads to this Mac | `gate.rs`, `is_named` | `a_name_that_leads_to_an_allowed_near_address_reaches_that_one_and_no_other` |
| A yes at home holds for a stranger's device in a café | It ends with the network. An open connection is cut off by `look_again` | Rights | Task 3b |
| **At the gate: who uses it** | | | |
| Another program on this Mac takes the gate as its way out | A word of 32 random bytes with each connection, or the gate hangs up | `socks.rs`, `hear` | `without_its_word_the_gate_answers_nobody` |
| It holds the door, so that no page gets in | Whoever shows no word has to go after 10 seconds. One door never takes more than half of what all doors have. **Open:** whoever keeps coming back can still slow a page down | `gate.rs` | `whoever_holds_the_door_without_a_word_has_to_go` |
| It takes the port of a gate that is gone, and hears the word from a page that is still open | The word is worth nothing any more, but the page would go wherever that program leads it. **Close the view first, then its gate** | The view | **Open** until Task 4 |
| A page opens connections until the server has no files left | 512 at one gate, 1,536 at all, and 64 more at each door, 512 at all doors. If the Mac gives the server fewer files, all of these are fewer, and the rest of Nonlinear keeps its part. The gate lets nobody else in until one of them leaves. **Open:** two or three storages together can fill all of it, and then the others wait | `gate.rs`, `room`, `serve` | `once_the_page_has_left_a_silent_website_gives_its_place_back` for one gate. How many one page opens: **needs a real browser** |
| A website never hangs up, so a page that left keeps its places | Once one side has ended, the other one has 30 silent seconds. What still moves isn't cut off, and a page that takes its time to read isn't either | `gate.rs`, `carry` | The same test, `a_page_that_pauses_in_a_download_gets_all_of_it` |
| A website doesn't read what a page sends, so the gate never hears that the page has left | The connection ends after two minutes in which nothing moved either way | `gate.rs`, `pour` | `an_upload_that_the_website_leaves_unread_ends`. How many of those one page can begin: **needs a real browser** |
| A name has hundreds of addresses, and each call holds a file | Eight are tried, two at a time. A silent one goes after five seconds, if another one waits | `gate.rs`, `first_few`, `direct` | `a_name_with_many_addresses_has_eight_tries_and_two_at_a_time`, `a_slow_address_has_its_time_while_no_other_waits` |
| A page opens and ends connections so fast that the Mac runs out of ports for half a minute, for every program | Nothing. Our own tests did it once, when many ran at the same time | | **Open**. How fast a page can: **needs a real browser** |
| A page is full of dead names, and the database waits with them | 64 names are looked up at once, so the database goes on. **Open:** all storages share the 64, so such a page delays every other one | `gate.rs`, `LOOK_UPS` | **Open**: no test fills it |
| A page sends to a host under "Never open" | The gate asks the list of its storage, by the name and by the address, without the port and with it, and again for open connections | `gate.rs`, `never` | `a_host_under_never_open_gets_nothing_whoever_asks`, `never_open_is_asked_for_each_storage_and_the_strictest_of_its_sharers_counts`, `never_open_for_one_port_holds_for_the_name_too`; the real list: Task 3b |
| It writes the host in another way, such as `bad.example..` | One dot at the end is taken off, and a name with nothing between two dots is refused | `address.rs`, `socks.rs` | `one_dot_at_the_end_changes_nothing_and_an_empty_part_is_refused`. Whether WebKit sends such a name at all: **needs a real browser** |
| The refused host has another name, too | Nothing. Only if its number stands on the list as well | | **Open** |
| A page uses an open HTTP/2 connection of another host for the refused one, because both share a certificate | Nothing in the gate, which can't read what goes through it | | **Open**. Whether WebKit does it: **needs a real browser** |
| A page sends to any other website | Nothing. The question says that it can | | **Open** |
| **Behind the Mac's own proxy** | | | |
| A public name leads home, and the proxy would follow it | The gate looks first, and asks the proxy for the address, not the name | `gate.rs`, `reach` | `behind_a_proxy_a_public_name_that_leads_home_isnt_followed_either` |
| The owner chose "Go by the name", and the name leads the proxy home | Names of home are never handed on, with any dots at their end, and no name with a port of Nonlinear. Nor is a name if even one of the addresses that the gate finds for it is refused. Nor is a name whose last part is a number, such as `127.0.0.0.1`: [the URL standard](https://url.spec.whatwg.org/#host-parsing) knows no such name, and a proxy could take it for this Mac. **Open:** everything else that the proxy reaches, and if it stands on this Mac, that is every other program here. The page Rules says so | `gate.rs`, `ask_proxy` | `a_proxy_that_takes_only_names_opens_nothing_until_the_owner_chose_it`, `a_name_of_home_or_an_odd_number_goes_to_no_proxy_with_any_dots_at_its_end`, `no_proxy_is_asked_by_name_for_a_port_of_nonlinear`, `a_name_with_one_refused_address_goes_to_no_proxy` |
| A proxy is asked for this Mac, and would take itself for it | An address of this Mac is only ever called directly, whatever else the name leads to | `gate.rs`, `reach`, `ask_proxy` | `no_proxy_is_ever_asked_for_this_mac` |
| The network itself names a proxy (WPAD), and that one sees which websites are open and can lead a page elsewhere | The gate goes where the Mac says. `https` still shows a wrong website. The Mac asks the network only if "Auto Proxy Discovery" is on | | **Open** |
| **What doesn't work yet:** a proxy that wants a name and a password | No website opens behind it, and nothing goes past it. The gate has no sign-in to give, says just that as its reason, and doesn't try the name there as a way out | `socks.rs`, `gate.rs`, `ask_proxy` | `a_proxy_that_wants_a_sign_in_says_so_and_never_gets_the_name`. The sign-in from the Mac: Task 4 |
| A proxy takes the connection and then says nothing | Nothing ends the wait but the page, and neither its next address nor the next way is tried. It holds one place | `gate.rs`, `ask_proxy` | **Open** |
| A page brings words of its own into what the proxy is told | Only letters, digits, `-`, `.` and `_` in a name | `socks.rs`, `hear` | `behind_a_proxy_it_looks_the_name_up_itself_and_asks_for_that_address` |
| Something goes past the proxy | Only if the Mac names "direct". Without an answer nothing goes out | `gate.rs`, `reach` | `it_goes_on_through_the_macs_own_proxy`; reading the Mac's settings: Task 4 |
| **What is left behind** | | | |
| A log names the pages | The gate has no log. Reasons for the bar are in memory only | `gate.rs` | `it_writes_down_no_address` |
| A backup holds the sign-ins | The storage's folder is left out of Time Machine | The view | Task 4 |
| **At the view** | | | |
| A page ends the app, covers the bar, or stands under another site's name | No entrance, no full screen, dialogs as words. The bar names the last page that really began | The view | Task 4 |
| A page takes the keys while the owner types | The window gives them only after the owner's own press or Tab | The view | Task 4 |
| A page finds the trace of a script, and uses it as a press | Our script asks by a message. The app starts none | The view | Tasks 4 and 5 |
| **Through the agent** | | | |
| A page tells the agent what to do | It is marked as text from outside. Each new website asks | `non web`, rights | Tasks 3b and 5. An agent can still believe it |
| An agent types a password, or reads one | Its typing there is refused before any key is sent. The Mac doesn't keep it out | `non web` | Task 5 |
| An agent goes on after **Stop everything** | **Whoever opens a tab or begins an agent's turn asks `store.work_stopped()` first.** The gate doesn't know who asks, so it can't. Open pages of an agent have to stop, too | The one who opens a tab | Tasks 4 and 5 |
| An agent acts with the owner's sign-in | A storage for each agent, and the words of the question | Rights | Task 3b, else open |
| A stolen window key opens an address or says yes | Both are only in the page `pane` | `pane` | Tasks 3b and 4 |

## The router's own public address

Nothing is built for it. A page that comes in this way reaches what the router shows from inside on that address: its settings page, and devices whose ports it passes on. Browsers don't stop it either: [it was tried against Chrome](https://blog.apnic.net/2023/06/27/state-of-dns-rebinding-in-2023/), with a router at home.

**What we would do, in Task 4.** macOS has a call that asks only the router for its public address: `DNSServiceNATPortMappingCreate`, with zero for the protocol, both ports and the time. With zeros it opens no port. It speaks PCP, NAT-PMP and UPnP, and calls back when the address or the network changes. The app's crate would make the call and hand the address to the gate as one more of the network, so that it counts as near. Without an answer all stays as it is now.

**What stays open all the same:** a router with these three switched off; a second router in front of it, because the call then says so but knows only the address of the inner one; the router's public IPv6 address. **Not known:** whether the call brings up the Mac's question about the local network. [Apple's note](https://developer.apple.com/documentation/technotes/tn3179-understanding-local-network-privacy) doesn't name it.

**What a person can do:** give the router's settings page a strong password of its own, switch off its remote access, keep it up to date, and try `http://` with the home's public address from inside. If the settings page comes up, the way is there.

The next one who attacks it is the fresh helper of Task 6.
