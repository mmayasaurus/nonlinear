# Who could attack the browser for agents, and how

Task 2 of [Watching agents](../superpowers/plans/2026-12-29-watching-agents.md). What was seen is in [the trial](watching-trial.md).

**As of 2027-01-01 only the gate is built, and nothing starts it.** No page can be opened. So a line is pinned only where a test of `crates/server/tests/gate.rs` stands. "Task 4", "3b", "5" or "6" is who has to build and pin it. "Open" is not stopped by anything.

Two walls hold a page away from this Mac, and they don't overlap: a **name** goes to the gate, and an address written as a **number** goes past every gate, so WebKit's list has to hold it.

| Who attacks, and how | What stops it | Checked where | Pinned by |
|---|---|---|---|
| **Past the gate** | | | |
| A page loads `http://127.0.0.1`, or a device by its number | WebKit's list refuses every number and `localhost`. Without it nothing loads | The view | Task 4 |
| A page calls by WebRTC or WebTransport | Both are switched off. If a macOS doesn't know a switch, the Browser says so first | The view | Task 4 |
| WebKit connects or fetches ahead of time | Three switches are off. Fetching ahead was never seen to begin | The view | Task 4 |
| WebKit looks a name up beside the gate, and the network learns which websites are open | Not known whether it does. Nothing gets in that way | | Task 4 tries it |
| The view gets its gate too late, or the gate is gone | The gate comes before the first page. WebKit doesn't go around a gate that is gone (seen) | The view | Task 4 |
| **At the gate: a name that leads home** | | | |
| A public name leads to this Mac, its network, or this Mac's own public address | The gate looks the name up itself, and looks at each address right before it connects | `gate.rs`, `look_at` | `a_public_name_that_leads_home_isnt_followed` |
| The name changes its address between the look and the call | It connects to the address that it looked at, and asks nobody again | `gate.rs`, `direct` | `a_name_that_changes_its_address_reaches_only_the_first` |
| The address is written in an old way, or hidden in a newer one | All forms are turned into one before the look | `address.rs`, `plain` | `every_way_to_write_this_mac_counts_as_this_mac` |
| A name leads to where clouds hand out their sign-ins | Nine addresses stay closed, whatever the owner allows. One that isn't on the list, outside of the known networks, is open | `address.rs` | `with_the_tick_a_websites_own_gate_reaches_the_network` |
| A page reaches Nonlinear itself, or another gate | Its ports are closed to every gate. **Whoever listens at a port has to say so with `Ours::hold`** | `gate.rs`, `look_at` | `no_gate_of_any_kind_reaches_nonlinear`; holding the real ports: Task 4 |
| A yes for one address is used for another one or another port | The address, the port and, for a name, the name have to fit | `gate.rs`, `is_named` | `a_yes_to_one_port_of_this_mac_opens_no_other` |
| A device says that its name means this Mac | A yes for a name in the network never leads to this Mac | `gate.rs`, `is_named` | `a_name_that_leads_to_an_allowed_near_address_reaches_that_one_and_no_other` |
| A yes at home holds for a stranger's device in a café | It ends with the network. An open connection is cut off by `look_again` | Rights | Task 3b |
| **At the gate: who uses it** | | | |
| Another program on this Mac takes the gate as its way out | A word of 32 random bytes with each connection, or the gate hangs up | `socks.rs`, `hear` | `without_its_word_the_gate_answers_nobody` |
| It holds the door, so that no page gets in | Whoever shows no word has to go after 10 seconds. Whoever keeps coming back can still slow a page down | `gate.rs` | `whoever_holds_the_door_without_a_word_has_to_go` |
| A page opens connections until the server has no files left | 512 at one gate, 1,536 at all. More have to wait. Two pages together can fill most of it | `gate.rs`, `room` | Open: no test fills it |
| A page is full of dead names, and the database waits with them | 64 names are looked up at once | `gate.rs`, `LOOK_UPS` | Open: no test fills it |
| A page sends to a host under "Never open" | The gate asks the list of its storage, by the name and by the address, and again for open connections | `gate.rs`, `never` | `a_host_under_never_open_gets_nothing_whoever_asks`, `never_open_is_asked_for_each_storage_and_the_strictest_of_its_sharers_counts`; the real list: Task 3b |
| A page sends to any other website | Nothing. The question says that it can | | Open |
| **Behind the Mac's own proxy** | | | |
| A public name leads home, and the proxy would follow it | The gate looks first, and asks the proxy for the address, not the name | `gate.rs`, `reach` | `behind_a_proxy_a_public_name_that_leads_home_isnt_followed_either` |
| The owner chose "Go by the name", and the name changes its address | Names of home are never handed on. Else nothing stops it, and the page Rules says so | `gate.rs` | `a_proxy_that_takes_only_names_opens_nothing_until_the_owner_chose_it`; else open |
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

Whoever didn't write this should look for a way that is missing: Step 2 of Task 2, and the attack in Task 6.
