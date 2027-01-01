"""Shared pieces for the Nonlinear mockups: icons, portraits, themes, page wrapper."""
import json, re

# ---------- icons: one drawing each, inked three ways ----------
# body = closed shapes, over = closed shapes that lie over the body, det = marks inside a body, line = open strokes
# stamp = what the open strokes have of their own in Stamp, whose thick line would close what makes the icon
I = {
 "waiting": dict(body=["M4.2 5.2C8.5 4 16 4.1 19.9 5c.8 3 .7 7.2 0 10.3-3.2.9-6.3.9-9.2.9l-4.100 3.700.3-3.900c-1-.1-2-.3-2.800-.6-.7-3.400-.6-7.200.1-10.200z"], det=["M9.800 8.500c.4-1.900 4.300-1.900 4.300.3 0 1.500-2.100 1.500-2.100 2.900", "M12 13.700v.1"]),
 "mine": dict(body=["M5 4.600c4.700-.5 9.500-.4 14.200-.1.4 5 .4 10-.1 15-4.700.4-9.400.4-14.100 0-.5-5-.5-9.900 0-14.900z"], det=["M8.300 9.200l7.300-.1", "M8.300 12.700l7.500.1", "M8.400 16.200l4.600-.1"]),
 "away": dict(body=["M12.300 3.900c4.700-.1 8.100 3.600 8 8.200-.1 4.700-3.700 8.200-8.300 8.100-4.600-.1-8.100-3.500-8-8.200.1-4.600 3.600-8 8.300-8.100z"], det=["M12.100 7.300l-.1 5 3.600 2.200"]),
 "rooms": dict(body=["M3.600 5.300c3.500-.8 7.500-.8 11-.1.5 2.400.5 4.900-.1 7.300-2.200.5-4.300.6-6.400.6l-3.400 2.800.2-3c-.5 0-.9-.1-1.300-.2-.5-2.500-.5-5 0-7.400z"], line=["M17.500 8.900c1 0 2 .1 2.900.3.5 2.200.5 4.600-.1 6.800-.4.1-.8.1-1.300.2l.2 3-3.400-2.900c-1.700 0-3.300-.1-4.800-.4"]),
 "crew": dict(body=["M8.600 11.300c-2-.1-3.200-1.500-3.100-3.400.1-1.900 1.400-3.200 3.300-3.100 1.900.1 3.100 1.500 3 3.400-.1 1.800-1.400 3.200-3.200 3.100z", "M2.900 19.400c.1-3.200 2.300-5.200 5.600-5.200 3.200 0 5.400 2 5.600 5.100-3.700.4-7.400.4-11.200.1z"], line=["M15.400 5.200c1.900-.2 3.300 1.100 3.400 2.900.1 1.700-.9 3-2.600 3.200", "M17 14.400c2.400.3 3.900 2 4.100 4.700"]),
 "search": dict(line=["M10.700 4.200c3.700-.1 6.500 2.800 6.400 6.400-.1 3.600-2.900 6.300-6.500 6.200-3.500-.1-6.200-2.800-6.200-6.400 0-3.500 2.800-6.200 6.900-6.100", "M15.400 15.300c1.600 1.500 3 3 4.500 4.700"]),
 "write": dict(line=["M12.300 5c-2.500-.1-4.900 0-7.100.2-.4 4.700-.4 9.200.1 13.700 4.500.4 9 .4 13.400-.1.3-2.200.3-4.500.2-6.800"], body=["M10.200 13.900l.6-2.700 7.600-7.500c1.200-.2 2.200.8 2 2l-7.500 7.600z"]),
 "board": dict(body=["M4.300 4.700c1.500-.2 2.900-.2 4.300 0 .3 4.800.2 9.600 0 14.500-1.500.2-2.900.1-4.300 0-.3-4.800-.3-9.600 0-14.500z", "M10.100 4.700c1.400-.2 2.800-.1 4.100 0 .2 3.100.2 6.100 0 9.200-1.400.2-2.700.2-4.100 0-.2-3.100-.2-6.200 0-9.200z", "M15.900 4.700c1.300-.2 2.700-.2 4 0 .3 3.900.2 7.900 0 11.900-1.400.1-2.700.1-4 0-.2-4-.2-8 0-11.900z"]),
 "list": dict(line=["M4.400 6.300l.2.100", "M8.500 6.200c3.800.2 7.500.1 11.300-.1", "M4.500 12.100l.1.1", "M8.400 12c3.900.2 7.600.2 11.400 0", "M4.400 17.900l.2.1", "M8.500 17.900c3.800.1 7.500.1 11.300-.1"]),
 "calendar": dict(body=["M4.500 6.200c5-.4 10-.4 15 0 .4 4.500.3 9-.1 13.300-4.900.4-9.900.4-14.800 0-.4-4.400-.4-8.800-.1-13.300z"], det=["M5.300 10.400c4.500-.3 9-.2 13.500 0"], line=["M8.400 3.700l.1 3.400", "M15.600 3.600l-.1 3.500"]),
 "table": dict(body=["M4.400 5c5-.4 10.100-.4 15.200 0 .4 4.700.4 9.300 0 14-5.100.3-10.100.3-15.100 0-.4-4.700-.4-9.300-.1-14z"], det=["M5 9.700c4.700.2 9.400.2 14.100 0", "M5 14.300c4.700-.1 9.400-.1 14.100.1", "M10 5.500l-.1 13"]),
 "filter": dict(line=["M4 6.500c5.300.2 10.700.1 16-.1", "M7.100 12.100c3.300.1 6.600.1 9.800-.1", "M10.200 17.600c1.200.1 2.400.1 3.700 0"]),
 "display": dict(body=["M13.200 5.700c1.400 0 2.400 1 2.400 2.300 0 1.400-1 2.400-2.400 2.400-1.300 0-2.400-1-2.400-2.400 0-1.300 1-2.300 2.400-2.300z", "M9.200 13.700c1.400 0 2.400 1 2.400 2.300 0 1.400-1 2.400-2.400 2.400-1.300 0-2.300-1-2.300-2.400 0-1.300 1-2.300 2.300-2.300z"], line=["M4.100 8c2.300.1 4.500.1 6.700 0", "M15.600 8c1.500 0 2.900 0 4.300-.1", "M4.100 16c1 0 1.900 0 2.800-.1", "M11.600 16c2.800.1 5.600.1 8.400 0"]),
 "plus": dict(line=["M12.100 5c-.2 4.700-.1 9.300 0 14", "M5 12.100c4.700-.2 9.300-.1 14 0"]),
 "brain": dict(body=["M12 6.600c-2.300-1.600-4.900-2-7.900-1.700-.3 4.200-.3 8.400 0 12.600 3-.2 5.600.2 7.900 1.800 2.300-1.600 4.900-2 7.900-1.800.3-4.200.3-8.400 0-12.600-3-.3-5.600.1-7.900 1.700z"], det=["M12 7.300c.1 3.900.1 7.700 0 11.200"]),
 "pr": dict(body=["M6.600 4.100c1.300 0 2.300 1 2.300 2.300s-1 2.300-2.300 2.300-2.300-1-2.300-2.300 1-2.300 2.300-2.300z", "M6.600 15.400c1.300 0 2.300 1 2.300 2.300 0 1.200-1 2.200-2.300 2.200s-2.300-1-2.300-2.200c0-1.300 1-2.300 2.300-2.300z", "M17.500 15.400c1.300 0 2.300 1 2.300 2.300 0 1.200-1 2.200-2.300 2.200s-2.300-1-2.300-2.200c0-1.300 1-2.300 2.300-2.300z"], line=["M6.600 8.700c.1 2.300.1 4.600 0 6.700", "M17.500 15.400c.1-2.500.1-4.700-.1-6.300-.2-1.700-1.200-2.600-2.900-2.700l-2.700.1", "M13.900 4.200l-2.300 2.300 2.400 2.300"]),
 "check": dict(line=["M5 12.700c1.600 1.500 3 3.100 4.300 4.800 3-4.300 6.200-8 9.900-11.300"]),
 "comment": dict(body=["M4.200 5.200C8.500 4 16 4.100 19.900 5c.8 3 .7 7.200 0 10.300-3.200.9-6.300.9-9.200.9l-4.100 3.700.3-3.900c-1-.1-2-.3-2.800-.6-.7-3.400-.6-7.200.1-10.200z"]),
 "blocked": dict(body=["M12.300 3.900c4.700-.1 8.100 3.600 8 8.200-.1 4.700-3.700 8.200-8.300 8.100-4.600-.1-8.100-3.500-8-8.200.1-4.600 3.600-8 8.300-8.100z"], det=["M7.300 7.200c3.200 3.100 6.300 6.300 9.300 9.700"]),
 "more": dict(line=["M5.600 12l.1.1", "M12 12l.1.1", "M18.300 12l.1.1"], heavy=1),
 "chevron": dict(line=["M9.300 5.800c2 2 4 4.100 5.700 6.200-1.800 2.200-3.700 4.200-5.700 6.200"]),
 "proof": dict(body=["M4.200 6.200c5.200-.4 10.400-.4 15.600 0 .4 4 .4 8 0 12-5.200.4-10.400.4-15.600 0-.4-4-.4-8 0-12z"], det=["M5 16c1.500-1.900 2.800-3.500 4-4.700 1.600 1.300 3 2.500 4.300 4 1-1 1.900-1.800 2.900-2.500 1 .7 2 1.600 2.900 2.600", "M15.200 9.200l.1.1"]),
 "pause": dict(line=["M8.500 5.200c-.1 4.600-.1 9.100.1 13.700", "M15.500 5.100c.1 4.600.1 9.200-.1 13.800"], heavy=1),
 "brush": dict(body=["M19.800 4.200c-3.800 2.200-7.200 5-9.900 8.500l1.900 1.900c3.500-2.800 6-6.300 8-10.400z", "M9.200 13.700c-2.100-.3-3.500.9-3.800 2.800-.2 1.200-.7 2-1.700 2.600 2.800 1.200 7.200.7 7.700-2.800z"]),
 "send": dict(body=["M4.500 11.900c5-2.900 10.200-5.300 15.500-7.300-1.700 5.400-3.900 10.500-6.700 15.300-.7-2.400-1.500-4.700-2.600-6.800-2-.4-4.100-.8-6.200-1.200z"], det=["M11 12.800l4.100-4"]),
 "folder": dict(body=["M3.900 6.100c1.900-.2 3.700-.2 5.500 0l2 2.300c2.900-.1 5.800-.1 8.700.1.3 3.400.3 6.900-.1 10.300-5.300.4-10.600.4-15.900 0-.5-4.200-.5-8.400-.2-12.700z"]),
 "start": dict(body=["M7.300 5.100c3.900 2.100 7.700 4.400 11.400 6.900-3.700 2.600-7.500 4.900-11.400 7-.3-4.600-.3-9.200 0-13.900z"]),
 "file": dict(body=["M6.300 3.900c2.500-.2 5-.2 7.400 0l4.600 4.700c.2 3.800.2 7.600-.1 11.400-4 .3-7.900.3-11.900 0-.3-5.400-.3-10.700 0-16.100z"], det=["M9.300 12.300l5.500-.1", "M9.300 15.800l5.600.1"], line=[]),
 "clip": dict(line=["M18.700 11.200l-6.900 7c-1.900 1.800-4.500 1.900-6.200.2-1.700-1.700-1.600-4.300.2-6.100l7-7.100c1.200-1.200 3-1.200 4.100-.1 1.200 1.200 1.100 2.900-.1 4.100l-6.900 7c-.6.6-1.400.6-2 .1-.5-.6-.5-1.400.1-2l6.300-6.400"], stamp={"stroke-width": 2, "stroke-linecap": "round"}),
 "film": dict(body=["M4.200 5.700c5.200-.4 10.400-.4 15.600 0 .4 4.200.4 8.500 0 12.700-5.200.4-10.400.4-15.600 0-.4-4.200-.4-8.500 0-12.700z"], det=["M10.200 9.200c1.700.9 3.300 1.900 4.800 3-1.600 1.100-3.200 2-4.900 2.900-.1-2-.1-3.900.1-5.900z"]),
 "docs": dict(body=["M8.2 3.8c3.6-.2 7.2-.2 10.8 0 .3 4.3.3 8.6 0 12.900-3.600.2-7.200.2-10.800 0-.3-4.300-.3-8.600 0-12.900z"], det=["M11.200 8.100l4.900-.1", "M11.200 11.700l4.900.1"], line=["M5 7.400c-.2 4.300-.2 8.600.1 12.800 3.400.3 6.800.3 10.200 0"]),
 "mock": dict(body=["M6.200 3.800c2.900-.2 5.800-.2 8.700 0 .3 5.400.3 10.900 0 16.300-2.900.2-5.800.2-8.700 0-.3-5.400-.3-10.900 0-16.300z"], over=["M12.800 10.800c2.800 1.100 5.400 2.300 7.900 3.700-1.300.5-2.500 1-3.600 1.600-.5 1.200-1 2.400-1.400 3.700-1.200-2.900-2.200-5.900-2.900-9z"]),
 "home": dict(body=["M4.200 11.200c2.500-2.500 5.100-4.800 7.900-7 2.700 2.100 5.300 4.400 7.700 6.900-.4 2.900-.6 5.900-.7 8.800-4.700.3-9.400.3-14.100 0-.1-2.900-.3-5.800-.8-8.700z"], det=["M10 18.700c.1-1.600.1-3.100 0-4.700 1.300-.1 2.700-.1 4 0-.1 1.600-.1 3.100 0 4.700"]),
 "seal": dict(body=["M12 3.600c1 .2 1.800 1.400 2.700 1.700 1 .3 2.300-.2 3.100.5.8.7.4 2.100.8 3 .4 1 1.700 1.700 1.700 2.800 0 1.100-1.300 1.800-1.700 2.800-.4.9 0 2.300-.8 3-.8.7-2.100.2-3.100.5-.9.3-1.700 1.500-2.700 1.500s-1.800-1.200-2.700-1.500c-1-.3-2.300.2-3.100-.5-.8-.7-.4-2.100-.8-3-.4-1-1.700-1.700-1.700-2.800 0-1.100 1.300-1.800 1.700-2.800.4-.9 0-2.300.8-3 .8-.7 2.100-.2 3.100-.5.9-.3 1.700-1.500 2.700-1.700z"], det=["M8.700 11.700c1 .8 1.900 1.700 2.600 2.700 1.200-2 2.500-3.700 4.100-5.300"]),
 "link": dict(line=["M10.200 13.700c1.400 1.500 3.500 1.500 5 .1l3-3c1.400-1.500 1.400-3.500 0-4.900-1.500-1.400-3.500-1.400-4.900 0l-1.300 1.300", "M13.800 10.300c-1.400-1.500-3.500-1.500-5-.1l-3 3c-1.400 1.500-1.400 3.500 0 4.900 1.500 1.400 3.500 1.400 4.900 0l1.300-1.300"]),
 "text": dict(line=["M5.500 6.200c4.300-.2 8.700-.2 13 0", "M12.100 6.100c.1 4.300.1 8.500-.1 12.700"]),
 "todo": dict(body=["M5 4.600c4.700-.5 9.500-.4 14.200-.1.4 5 .4 10-.1 15-4.700.4-9.400.4-14.100 0-.5-5-.5-9.900 0-14.900z"], det=["M8.300 12.400c1.100.9 2 1.900 2.800 3 1.500-2.600 3-4.700 4.900-6.600"]),
 "point": dict(body=["M5.500 4.300c5 1.900 9.700 4.200 14.100 6.800-2.300.7-4.400 1.500-6.300 2.600-1 2-1.800 4-2.500 6.200-2.200-5-4-10.200-5.300-15.600z"]),
 "shape": dict(body=["M4.200 9.200c3.200-.2 6.400-.2 9.600 0 .3 3.400.3 6.800 0 10.200-3.200.2-6.400.2-9.600 0-.3-3.400-.3-6.800 0-10.200z"], line=["M10.300 6.500c1-1.800 2.900-2.900 5-2.700 2.900.2 4.900 2.400 4.800 5.200-.1 2.300-1.500 4-3.500 4.700"]),
 "sun": dict(body=["M12 7.900c2.300 0 4.100 1.800 4.100 4.100s-1.800 4.100-4.100 4.100-4.100-1.800-4.100-4.100 1.800-4.100 4.100-4.100z"], line=["M12 3.300v1.500", "M12.100 19.300l-.1 1.500", "M3.300 12h1.500", "M19.300 12.100l1.500-.1", "M5.900 5.800l1 1.100", "M17.200 17.100l1 1.100", "M18.200 5.900l-1.100 1", "M6.900 17.100l-1 1.100"]),
 "moon": dict(body=["M13.900 4c-4.800-.2-8.700 3.500-8.700 8.200 0 4.600 3.600 8.100 8.200 8 2.900-.1 5.200-1.400 6.500-3.700-6.200.9-10.200-6.200-6-12.500z"]),
 "mac": dict(body=["M5.200 5.400c4.500-.3 9-.3 13.600 0 .2 3.300.2 6.600 0 9.900-4.600.2-9.100.2-13.600 0-.2-3.300-.2-6.600 0-9.900z"], line=["M3.200 18.900c5.900.3 11.700.3 17.600 0"]),
 "undo": dict(line=["M8.200 5.200L4.500 8.900l3.800 3.600", "M4.800 8.900c3.300-.2 6.300-.2 9.100.1 3.500.4 5.700 2.500 5.700 5.400 0 2.900-2.200 4.700-5.600 4.700-1.700.1-3.400 0-5-.1"]),
 "flag": dict(body=["M6.400 5c3.900-1.300 7.700 1.200 11.900 0-.9 1.500-1.500 3-1.700 4.400.4 1.300 1 2.600 1.900 3.900-4.200 1.100-8-1.300-12.100-.1z"], line=["M6.300 4.300c.1 5.200.1 10.400 0 15.700"]),
 "quiet": dict(line=["M3.300 12.200c1.200 0 2.300 0 3.400-.1l2.300-5.700 2.700 10.700 1.900-5c2.400.1 4.700.1 7.100 0"]),
 "nobody": dict(line=["M4.300 8.300c0-2.500 1.400-3.900 3.900-4", "M10.700 4.200l2.700.1", "M15.900 4.300c2.500.1 3.800 1.500 3.900 3.900", "M19.800 10.700v2.700", "M19.800 15.900c-.1 2.500-1.500 3.800-3.900 3.900", "M13.400 19.800l-2.700.1", "M8.200 19.800c-2.500-.1-3.800-1.500-3.900-3.900", "M4.200 13.400l.1-2.700"], stamp={"stroke-linecap": "butt"}),
 "same": dict(line=["M9.200 6.500c3.100 0 5.500 2.400 5.500 5.500s-2.400 5.500-5.500 5.400c-3.100 0-5.400-2.400-5.400-5.400 0-3.100 2.300-5.500 5.400-5.500z", "M14.800 6.500c3.100 0 5.400 2.400 5.400 5.500 0 3-2.300 5.400-5.400 5.400s-5.500-2.300-5.500-5.400 2.400-5.500 5.500-5.500z"]),
 "trash": dict(body=["M6.600 7.400c.2 4.100.5 8.100 1 12.100 2.900.3 5.900.3 8.800 0 .5-4 .8-8 1-12.100-3.600.2-7.200.2-10.800 0z"], det=["M10.300 11l.2 5.200", "M13.800 11l-.2 5.200"], line=["M4.800 7.200c4.800.3 9.600.3 14.400 0", "M9.500 6.900c.1-1.700.9-2.600 2.500-2.600s2.400.9 2.500 2.600"]),
 "tag": dict(body=["M4.700 5c2.500-.3 4.900-.3 7.300-.1l7.700 7.700c-2.100 2.500-4.400 4.800-6.900 7L5 11.900c-.3-2.300-.4-4.600-.3-6.900z"], det=["M8.700 8.800l.1.1"]),
 "person": dict(body=["M12.100 11.300c-2.100-.1-3.500-1.600-3.400-3.700.1-2 1.600-3.400 3.600-3.300 2.100.1 3.400 1.600 3.300 3.700-.1 1.900-1.500 3.400-3.500 3.300z", "M5.600 19.700c.1-3.500 2.600-5.700 6.400-5.700s6.300 2.200 6.400 5.600c-4.300.5-8.500.5-12.800.1z"]),
 "inbox": dict(body=["M4.300 5.300c5.100-.4 10.300-.4 15.400 0 .4 4.600.4 9.200 0 13.700-5.100.4-10.300.4-15.400 0-.4-4.500-.4-9.100 0-13.700z"], det=["M4.600 13.300c1.500 0 2.900 0 4.300.1.3 1.700 1.400 2.600 3.100 2.600s2.800-.9 3.100-2.600c1.400-.1 2.800-.1 4.300-.1"]),
 "cloud": dict(body=["M7.300 18.600c-2.600 0-4.300-1.700-4.200-4 .1-2 1.500-3.500 3.500-3.700.3-3 2.500-5 5.500-4.900 2.600.1 4.600 1.700 5.200 4.200 2.200.2 3.700 1.900 3.700 4.200-.1 2.500-1.900 4.200-4.500 4.200-3.100.1-6.200.1-9.200 0z"]),
 "stats": dict(body=["M4.200 12.600c1.200-.1 2.300-.1 3.500 0 .1 2.200.1 4.300 0 6.500-1.200.1-2.300.1-3.500 0-.1-2.200-.1-4.300 0-6.500z", "M10.300 5c1.200-.1 2.300-.1 3.500 0 .1 4.700.1 9.400 0 14.100-1.200.1-2.300.1-3.500 0-.1-4.700-.1-9.400 0-14.100z", "M16.400 9c1.200-.1 2.300-.1 3.500 0 .1 3.400.1 6.700 0 10.100-1.200.1-2.300.1-3.500 0-.1-3.400-.1-6.700 0-10.100z"]),
 "key": dict(body=["M8.3 11.6c2.400-.1 4.200 1.600 4.200 4 0 2.300-1.800 4.100-4.200 4.100s-4.200-1.800-4.200-4.100c0-2.400 1.800-4.100 4.200-4z"], line=["M11.300 12.700c2.700-2.800 5.300-5.500 8-8.100", "M15.900 7.900l2.600 2.500"]),
 "close": dict(line=["M6.400 6.500c3.700 3.600 7.500 7.300 11.200 11.100", "M17.700 6.300c-3.800 3.700-7.500 7.500-11.300 11.300"]),
}

def _paths(ps, **a):
    at = " ".join(f'{k.replace("_","-")}="{v}"' for k, v in a.items())
    return "".join(f'<path d="{p}" {at}></path>' for p in ps)

def symbol(name, kind):
    d = I[name]; b, o, t, l = (d.get(k, []) for k in ("body", "over", "det", "line"))
    h = d.get("heavy")
    if kind == "p":
        inner = f'<g fill="none" stroke="currentColor" stroke-width="{2.6 if h else 1.7}" stroke-linecap="round" stroke-linejoin="round">' + _paths(b+o+t+l) + "</g>"
    elif kind == "s":
        full = lambda ps: '<g fill="currentColor" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round">' + _paths(ps) + "</g>"
        inner = full(b) if b else ""
        if o: inner += '<g fill="none" style="stroke: var(--ko)" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round">' + _paths(o) + "</g>" + full(o)  # a gap around it
        if t: inner += '<g fill="none" style="stroke: var(--ko)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + _paths(t) + "</g>"
        if l:
            how = {"stroke-width": 3.8 if h else 2.9, "stroke-linecap": "square", "stroke-linejoin": "miter", **d.get("stamp", {})}
            inner += '<g fill="none" stroke="currentColor" ' + " ".join(f'{k}="{v}"' for k, v in how.items()) + ">" + _paths(l) + "</g>"
    else:
        allp = b+o+t+l
        inner = f'<g fill="none" stroke="currentColor" stroke-width="{4.6 if h else 3.8}" stroke-linecap="round" stroke-linejoin="round" opacity=".3">' + _paths(allp) + "</g>"
        inner += f'<g fill="none" stroke="currentColor" stroke-width="{2.4 if h else 1.6}" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="2.7 2.6">' + _paths(allp) + "</g>"
    return f'<symbol id="{kind}-{name}" viewBox="0 0 24 24">{inner}</symbol>'

# ---------- status marks: a ring that fills up as work moves along ----------
RING = "M12.200 4.300c4.400-.1 7.600 3.300 7.500 7.600-.1 4.400-3.400 7.700-7.700 7.600-4.300-.1-7.600-3.300-7.500-7.700.1-4.300 3.300-7.400 7.700-7.500z"
def _st(fill="", extra="", dash="", solid=False):
    r = f'<path d="{RING}" fill="{"currentColor" if solid else "none"}" stroke="currentColor" stroke-width="2" {dash}></path>'
    return r + fill + extra
KO = 'fill="none" style="stroke: var(--ko)" stroke-width="2.300" stroke-linecap="round" stroke-linejoin="round"'
STAT = {
 "backlog": ("Backlog", "--mut", _st(dash='stroke-dasharray="2.600 3"')),
 "todo": ("To do", "--mut", _st()),
 "progress": ("In progress", "--prog", _st('<path d="M12.100 7.600c-2.400 0-4.300 1.900-4.300 4.300s1.900 4.300 4.300 4.300c-.2-2.900-.2-5.700 0-8.600z" fill="currentColor"></path>')),
 "review": ("In review", "--rev", _st('<path d="M12.100 7.600c-2.400 0-4.300 1.900-4.300 4.300s1.900 4.300 4.300 4.300 4.300-1.900 4.300-4.300c-1.400.1-2.900.1-4.300 0 .1-1.400.1-2.900 0-4.300z" fill="currentColor"></path>')),
 "merged": ("Needs a check", "--merg", _st('<circle cx="12.1" cy="11.900" r="4.500" fill="currentColor"></circle>')),
 "done": ("Done", "--done", _st(solid=True, extra=f'<path d="M8.500 12.200c1.100.9 2 1.800 2.800 2.900 1.400-2.300 2.900-4.200 4.600-5.900" {KO}></path>')),
 "stuck": ("Stuck", "--stuck", _st(solid=True, extra=f'<path d="M12.100 8.200l-.1 4.300M12 15.600v.1" {KO}></path>')),
}
PRI = {
 "urgent": '<path d="M5 4.800c4.700-.3 9.400-.3 14.100 0 .3 4.800.3 9.600 0 14.400-4.700.3-9.400.3-14.100 0-.3-4.800-.3-9.600 0-14.400z" fill="currentColor"></path><path d="M12.100 8l-.1 5M12 16.300v.1" fill="none" style="stroke: var(--ko)" stroke-width="2.400" stroke-linecap="round"></path>',
 "high": '<g fill="none" stroke="currentColor" stroke-width="3.200" stroke-linecap="round"><path d="M5.500 15.500l.1 3.300"></path><path d="M12 10.800l-.1 8"></path><path d="M18.400 5.600l.1 13.200"></path></g>',
 "medium": '<g fill="none" stroke="currentColor" stroke-width="3.200" stroke-linecap="round"><path d="M5.500 15.500l.1 3.300"></path><path d="M12 10.800l-.1 8"></path><path d="M18.400 5.600l.1 13.200" opacity=".28"></path></g>',
 "low": '<g fill="none" stroke="currentColor" stroke-width="3.200" stroke-linecap="round"><path d="M5.500 15.500l.1 3.300"></path><path d="M12 10.800l-.1 8" opacity=".28"></path><path d="M18.400 5.600l.1 13.200" opacity=".28"></path></g>',
}

# ---------- crew portraits ----------
def sheep(wool, shade, face, eye, fringe="", horns="", patch=""):
    puffs = "".join(f'<circle cx="{x}" cy="{y}" r="{r}"></circle>' for x, y, r in [(9.6,12,4.700),(13.500,8.400,4.400),(18.800,8.400,4.400),(22.600,12,4.700),(7.900,17.200,4.200),(24.200,17.200,4.200),(16,15,8)])
    return (f'{horns}<g fill="{wool}">{puffs}</g>{patch}'
      f'<path d="M10.400 16.200c-2.500-1-4.600-.5-6 1.400 1.500 1.700 3.800 2.100 6.100 1.200z" fill="{shade}"></path><path d="M21.700 16.200c2.500-1 4.600-.5 6 1.400-1.500 1.700-3.800 2.100-6.100 1.200z" fill="{shade}"></path>'
      f'<path d="M10.700 15.600c.1-2.900 2.300-4.300 5.300-4.300s5.200 1.400 5.300 4.300c.1 5.300-1.800 11.200-5.300 11.200s-5.400-5.900-5.300-11.200z" fill="{face}"></path>'
      f'<g fill="{wool}">{fringe}</g><circle cx="13.500" cy="18" r="1.5" fill="{eye}"></circle><circle cx="18.500" cy="18" r="1.5" fill="{eye}"></circle>'
      f'<path d="M14.500 23.300c.9.8 2.100.8 3 0" fill="none" stroke="{eye}" stroke-width="1.100" stroke-linecap="round"></path>')
def skein(a, b):
    return (f'<path d="M12.200 7.500c-.4-3.600 7.900-3.700 7.600 0" fill="none" stroke="{b}" stroke-width="2.200" stroke-linecap="round"></path>'
      f'<path d="M9.500 9.300c3.700-3.100 9.300-3 13 .1 1.400 3.300-.6 5.400-3 6.900 2.700 1.800 4.500 4.500 3 7.600-3.700 3.200-9.500 3.200-13.100 0-1.400-3.200.4-5.800 3.100-7.600-2.500-1.500-4.400-3.700-3-7z" fill="{a}"></path>'
      f'<g fill="none" stroke="{b}" stroke-width="1.300" stroke-linecap="round"><path d="M11 10.500c1 3.200 7.800 5.500 9.500 12.300"></path><path d="M14.800 8.300c1 3 5.300 4.300 6.500 7"></path><path d="M10.800 22.600c.6-2.800 2.200-4.300 4.400-5.600"></path><path d="M15 25c.2-2 1.100-3.600 2.600-5"></path></g>')
FR = '<circle cx="13.300" cy="12.200" r="2.500"></circle><circle cx="16.200" cy="11.400" r="2.700"></circle><circle cx="19" cy="12.300" r="2.400"></circle>'
FR2 = FR + '<circle cx="14.200" cy="14.200" r="2.100"></circle><circle cx="17.700" cy="14.300" r="2.200"></circle>'
HORN = '<g fill="none" stroke="#8C7B66" stroke-width="2.600" stroke-linecap="round"><path d="M12.500 7.500C11.500 4.500 9.700 3 7.300 2.600"></path><path d="M19.500 7.500c1-3 2.800-4.500 5.200-4.900"></path><path d="M8.300 11c-3.300-.2-5.300 1.500-5.500 4.600"></path><path d="M23.700 11c3.300-.2 5.300 1.500 5.500 4.600"></path></g>'
AV = {
 "Merino": ("Claude", "#7F9DB5", sheep("#FFFFFF", "#D9A08B", "#EDBBA8", "#3B2A26", FR)),
 "Shetland": ("Claude", "#E3CDB8", sheep("#7B5843", "#4B3328", "#3A2820", "#F1E4DA", FR)),
 "Romney": ("Claude", "#6F9382", sheep("#FBF4E6", "#A08870", "#C9AF93", "#2F2620", FR2)),
 "Jacob": ("Claude", "#B9B4C6", sheep("#F6F4F1", "#38322F", "#38322F", "#F6F4F1", FR, HORN, '<g fill="#38322F"><circle cx="8.300" cy="13" r="3.600"></circle><circle cx="23.500" cy="17.500" r="3.500"></circle></g><path d="M15 12.500h2l.6 13.500h-3.200z" fill="none"></path>')),
 "Madder": ("Codex", "#F1D3CD", skein("#B4382F", "#7E1F1B")),
 "Weld": ("Codex", "#F1E5BC", skein("#D3A518", "#8E6B06")),
 "Niddy": ("Gemini", "#CFE0EC", '<path d="M16 3.500l.1 25" stroke="#8A5A34" stroke-width="2.200" stroke-linecap="round"></path><path d="M16 9.500c3.600 3 6.300 6.600 7.200 11.200-4.700 1.300-9.600 1.300-14.400 0 .9-4.600 3.500-8.200 7.200-11.200z" fill="#3F86B8"></path><g fill="none" stroke="#1F5680" stroke-width="1.200" stroke-linecap="round"><path d="M13.300 12.500c1.800.9 3.700.9 5.500 0"></path><path d="M11.300 15.700c3.100 1.200 6.300 1.200 9.500 0"></path><path d="M9.800 18.700c4.100 1.300 8.300 1.300 12.500 0"></path></g><path d="M6.300 21.500c6.400-1 13-1 19.400 0 .5.900.4 1.700-.1 2.400-6.400.9-12.900.9-19.300 0-.4-.8-.4-1.600 0-2.400z" fill="#B5804F"></path>'),
 "Bobbin": ("GLM", "#D6E5D3", '<path d="M10 8.500h12v15H10z" fill="#4E8B5B"></path><g fill="none" stroke="#2B5A37" stroke-width="1.300" stroke-linecap="round"><path d="M10 11.700c4-.8 8-.8 12 .3"></path><path d="M10 14.900c4-.8 8-.8 12 .3"></path><path d="M10 18.100c4-.8 8-.8 12 .3"></path><path d="M10 21.200c4-.8 8-.8 12 .3"></path></g><path d="M7 5.300c6-.7 12-.7 18 0 .5 1.300.4 2.500 0 3.700-6 .6-12 .6-18 0-.4-1.200-.5-2.400 0-3.700z" fill="#B5804F"></path><path d="M7 23c6-.7 12-.7 18 0 .5 1.300.4 2.500 0 3.700-6 .6-12 .6-18 0-.4-1.200-.5-2.400 0-3.700z" fill="#B5804F"></path>'),
 "Distaff": ("Claude", "#EBD9C0", '<path d="M15.600 14.500c.2 4.700.3 9.300.2 14" fill="none" stroke="#7A4E2C" stroke-width="2.6" stroke-linecap="round"></path><path d="M16 2.500c4.500 1.500 7.300 4.700 7.300 9 0 4.200-2.900 7-7.300 8.200-4.500-1.200-7.400-4-7.400-8.200 0-4.300 2.900-7.500 7.400-9z" fill="#FFFFFF"></path><g fill="none" stroke="#B99E7C" stroke-width="1.300" stroke-linecap="round"><path d="M16 5c-2.300 4-2.300 8.700 0 13"></path><path d="M12.200 7.500c-1 2.800-.8 5.600.6 8.300"></path><path d="M19.800 7.500c1 2.800.8 5.600-.6 8.300"></path></g><path d="M10.300 14.700c3.700 1.700 7.600 1.700 11.400 0" fill="none" stroke="#B4382F" stroke-width="2.2" stroke-linecap="round"></path>'),
 "Cormo": ("Claude", "#D8C3A5", sheep("#A9AFB6", "#565D66", "#434951", "#F2F0EC", FR)),
 "Fred": ("You", "#2E4A86", '<text x="16" y="21.500" text-anchor="middle" font-size="16" font-weight="700" fill="#FFFFFF" font-family="inherit">F</text>'),
}

# Faces nobody has yet. The two makers give as many as there are colors.
FREE = {
 "Gray sheep": AV["Cormo"],  # until it is added
 "Cream sheep": ("Claude", "#8FA8A0", sheep("#EFE3CB", "#8A6A4F", "#6B4F3A", "#FBF4E6", FR2)),
 "Black sheep": ("Claude", "#C9D3E3", sheep("#3B3A40", "#8C6F60", "#A98A78", "#241F1E", FR)),
 "Rust sheep": ("Claude", "#CFE0D3", sheep("#A8603A", "#F0D9C2", "#F6E6D4", "#4A2C1C", FR2)),
 "Blue skein": ("Codex", "#CFDBEE", skein("#3C62A8", "#1F3A6E")),
 "Violet skein": ("Codex", "#E2D6EA", skein("#7E569E", "#4C2F66")),
 "Green skein": ("Codex", "#DCE6C8", skein("#6E8F3A", "#41591D")),
 "Orange skein": ("Codex", "#F6DFC6", skein("#D97B2B", "#8F4A12"))}

# ---------- themes ----------
KEYS = "side panel card well ink mut line sel acc onacc soft prog rev merg done stuck ask".split()
T = {
 "fleece-l": "#EEF0F0 #FFFFFF #FFFFFF #F5F7F7 #1D2226 #596067 #DCE1E2 #DDE3E6 #2E4A86 #FFFFFF #E6EBF6 #936000 #2B68AA #7A4A86 #2C7447 #B3372F #2E4A86",
 "fleece-d": "#15181B #1C2023 #252A2E #181C1F #ECEFF1 #A5AEB5 #343B40 #2D3439 #9DB7EE #131A2A #28324A #E0B04A #8DB8E8 #CBA5D6 #86C29A #F2938A #9DB7EE",
 "sheep-l": "#E9E6E4 #FDFCFC #FFFFFF #F3F1F0 #231E1B #625953 #D9D3CF #DAD4D0 #3A2F29 #FFFFFF #E8E3E0 #835500 #2B5F99 #744280 #2A6B42 #A93028 #2B5F99",
 "sheep-d": "#1A1817 #211F1D #2A2725 #1D1B19 #EFECE8 #ABA49D #3A3633 #35312E #B9CDE3 #16202B #2D353E #E0B04A #8DB8E8 #CBA5D6 #86C29A #F2938A #B9CDE3",
 "indigo-l": "#E4E9F6 #FBFCFF #FFFFFF #F0F3FB #16213F #505D7F #CFD8EC #D2DBF1 #263F85 #FFFFFF #E1E8F8 #835400 #235E9E #70418A #256A43 #AD2F2A #263F85",
 "indigo-d": "#111B36 #172445 #1F2E55 #142040 #EDF1FB #A9B6D6 #2E3F6B #263862 #EDF1FB #14203F #293B66 #F0C566 #8FC1F5 #D6B3E8 #8CD0A8 #FFA598 #EDF1FB",
 "madder-l": "#F1DFDC #FDF8F7 #FFFFFF #F8ECEA #3A1A1A #75504D #E4CCC8 #E8CDC8 #9C2F2C #FFFFFF #F6DEDA #875900 #2C5F97 #7A4277 #2C6A43 #B02A22 #2C5F97",
 "madder-d": "#241112 #2E1718 #3A1F20 #291415 #F8ECEA #CDA9A5 #523031 #482829 #F4C4BC #351415 #4A2A2B #E8B95A #9CC3EE #D9B3E3 #93CCA5 #FF8F82 #9CC3EE",
}
# Marigold: warm paper, plum and brass. Sea Glass: green water and coral. They stand apart, because
# every drawing brings the colors in T along, and only those in yours.py show these two.
T_MORE = {
 "gold-l": "#FBE4AE #FFFAEE #FFFFFF #FFF2D6 #33200F #745842 #EFD9A8 #F6D68B #A23A90 #FFFFFF #F6E3F0 #965501 #1967AB #804CB3 #1F743B #BE2F2C #A23A90",
 "gold-d": "#1F1226 #2A1931 #37223F #24152B #FBF1E3 #BA9DB7 #523A5B #47304F #D59D01 #1F1226 #4A3536 #CD8134 #549AC9 #B97FC6 #49A46E #E2726B #D59D01",
 "sea-l": "#BFEBE0 #F4FDFA #FFFFFF #E2F7F1 #07302F #325F62 #B5DDD3 #A3DDCF #BE2148 #FFFFFF #FFE4E6 #8C5700 #2863AB #7F46B4 #13723B #BA2D1F #BE2148",
 "sea-d": "#04262B #083339 #0F4147 #062C32 #E9FBF6 #99C8C8 #1F5B61 #17545A #F78495 #04262B #4A3440 #D09F38 #61AFDA #C295E3 #41BB7F #F88876 #F78495",
}
MODES = {"Light": "l", "Dark": "d"}
THEMES = {"Fleece": "fleece", "Black Sheep": "sheep", "Indigo": "indigo", "Madder": "madder"}
SETS = {"Pencil": "p", "Stamp": "s", "Yarn": "y"}
def css():
    out = []
    for k, v in T.items():
        out.append(f".t-{k}{{" + ";".join(f"--{a}:{b}" for a, b in zip(KEYS, v.split())) + ";--ko:var(--panel)}")
    return "\n".join(out)
FONT = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible+Next:wght@400;500;600;700&display=swap">'
FF = "font-family: 'Atkinson Hyperlegible Next', 'Segoe UI', system-ui, sans-serif"

def lum(h):
    c = [int(h[i:i+2], 16)/255 for i in (1, 3, 5)]
    c = [x/12.92 if x <= .03928 else ((x+.055)/1.055)**2.4 for x in c]
    return .2126*c[0]+.7152*c[1]+.0722*c[2]
def contrast(a, b):
    x, y = sorted((lum(a), lum(b)), reverse=True); return (x+.05)/(y+.05)
def mixed(a, b, much):
    """`much` of a over b, as color-mix() does it."""
    part = lambda h: [int(h[i:i + 2], 16) for i in (1, 3, 5)]
    return "#" + "".join(f"{round(x * much + y * (1 - much)):02X}" for x, y in zip(part(a), part(b)))
def check_contrast():
    bad = []
    for n, v in {**T, **T_MORE}.items():
        t = dict(zip(KEYS, v.split()))
        for fg in ("ink", "mut", "prog", "rev", "merg", "done", "stuck", "ask"):
            for bg in ("side", "panel", "card", "well"):
                c = contrast(t[fg], t[bg])
                if c < 4.5: bad.append((n, fg, bg, round(c, 2)))
        for fg, bg in (("mut", "sel"), ("ink", "sel"), ("onacc", "acc"), ("acc", "panel"), ("acc", "soft"), ("acc", "side")):
            c = contrast(t[fg], t[bg])
            if c < 4.5: bad.append((n, fg, bg, round(c, 2)))
        # On a chosen row or an open menu line words are ink or muted. Only marks keep
        # their color there, and a mark needs 3 to 1.
        for bg in ("soft", "sel"):
            for fg, need in [("ink", 4.5), ("mut", 4.5)] + [(m, 3) for m in ("prog", "rev", "merg", "done", "stuck", "ask")]:
                c = contrast(t[fg], t[bg])
                if c < need: bad.append((n, fg, bg, round(c, 2)))
        # Charts: a gray bar on the page, and the filled part of a bar against its empty part.
        for n1, x, y in (("gray bar", mixed(t["mut"], t["panel"], .7), t["panel"]), ("blue bar", t["rev"], mixed(t["rev"], t["panel"], .18)), ("red bar", t["stuck"], mixed(t["stuck"], t["panel"], .18))):
            c = contrast(x, y)
            if c < 3: bad.append((n, n1, round(c, 2)))
        c = contrast(t["panel"], t["stuck"])
        if c < 4.5: bad.append((n, "panel", "stuck", round(c, 2)))
    return bad

# ---------- small builders ----------
class Page:
    def __init__(s): s.icons, s.stats, s.avs, s.pris = [], [], [], []
    def _add(s, l, x):
        if x not in l: l.append(x)
    def ic(s, n, size=18, extra=""):
        s._add(s.icons, n)
        return f'<svg width="{size}" height="{size}" viewBox="0 0 24 24" aria-hidden="true" style="flex: none; {extra}"><use href="{{{{i.{n}}}}}"></use></svg>'
    def st(s, n, size=18):
        s._add(s.stats, n); lab, col, _ = STAT[n]
        return f'<svg width="{size}" height="{size}" viewBox="0 0 24 24" role="img" aria-label="{lab}" style="flex: none; color: var({col})"><use href="#st-{n}"></use></svg>'
    def pri(s, n, size=16):
        s._add(s.pris, n); c = "--stuck" if n == "urgent" else "--mut"
        return f'<svg width="{size}" height="{size}" viewBox="0 0 24 24" role="img" aria-label="{n.capitalize()} priority" style="flex: none; color: var({c})"><use href="#pr-{n}"></use></svg>'
    def av(s, n, size=22):
        s._add(s.avs, n)
        return f'<svg width="{size}" height="{size}" viewBox="0 0 32 32" role="img" aria-label="{n}" style="flex: none; border-radius: {round(size*.3)}px; background: {(AV.get(n) or FREE[n])[1]}"><use href="#av-{n.replace(" ", "-")}"></use></svg>'
    def defs(s, sets="psy"):
        o = [symbol(n, k) for n in s.icons for k in sets]
        o += [f'<symbol id="st-{n}" viewBox="0 0 24 24">{STAT[n][2]}</symbol>' for n in s.stats]
        o += [f'<symbol id="pr-{n}" viewBox="0 0 24 24">{PRI[n]}</symbol>' for n in s.pris]
        o += [f'<symbol id="av-{n.replace(" ", "-")}" viewBox="0 0 32 32">{(AV.get(n) or FREE[n])[2]}</symbol>' for n in s.avs]
        return '<svg width="0" height="0" aria-hidden="true" style="position: absolute">' + "".join(o) + "</svg>"

MARK = '<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" style="flex: none; color: var(--acc)"><path d="M2.500 15.500c2.700-9.300 5.900-10.300 7.900-4.600 1.900 5.700 4.900 7.300 7.200 1.300.7-1.900 1.900-3.600 3.900-4.700" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"></path></svg>'

def fixnum(h):  # tidy 4.700 -> 4.7 inside drawing data
    return re.sub(r'(\.\d*?[1-9])0+(?=[^\d])', r'\1', re.sub(r'\.0+(?=[^\d])', '', h))

def wrap(title, body, page, w, h, root_style, theme="Fleece", icons="Pencil", mode="Light", extra_props=None, js_state="", js_vals="", tweak=True, extra_css="", theme_hole=None, mode_hole=None, sets="psy"):
    props = {}
    if tweak:
        props["theme"] = {"editor": "enum", "options": list(THEMES), "default": theme}
        props["mode"] = {"editor": "enum", "options": list(MODES), "default": mode}
        props["icons"] = {"editor": "enum", "options": list(SETS), "default": icons}
    props.update(extra_props or {}); props["$preview"] = {"width": w, "height": h}
    icomap = "{" + ", ".join(f"{n}: '#' + k + '-{n}'" for n in page.icons) + "}"
    js = f"""class Component extends DCLogic {{
{js_state}
renderVals() {{
const theme = {theme_hole or "this.props.theme ?? '" + theme + "'"};
const set = {"this.state.icons" if theme_hole else "this.props.icons ?? '" + icons + "'"};
const mode = {mode_hole or "this.props.mode ?? '" + mode + "'"};
const t = 't-' + ({json.dumps(THEMES)}[theme] || 'fleece') + '-' + (mode === 'Dark' ? 'd' : 'l');
const k = {json.dumps(SETS)}[set] || 'p';
return {{ t, i: {icomap}{js_vals} }};
}}
}}"""
    defs = fixnum(page.defs(sets))
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>{title}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
{FONT}
<style>
body{{margin:0}}
{css()}
.nl a{{color:inherit;text-decoration:none}}.nl button,.nl input{{font:inherit;color:inherit}}
.nl a:hover,.nl button:hover{{filter:brightness(.97)}}
.nl ::placeholder{{color:var(--mut);opacity:1}}
.nl :focus-visible{{outline:2px solid var(--acc);outline-offset:2px}}
{extra_css}
</style>
</helmet>
<div class="nl {{{{t}}}}" style="{FF}; font-size: 14px; line-height: 1.4; color: var(--ink); background: var(--side); {root_style}">
{defs}
{body}
</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{json.dumps(props).replace("&","&amp;").replace("'","&#39;")}'>
{js}
</script>
</body>
</html>
"""

APP = "box-sizing: border-box; min-height: 100vh; display: flex; flex-wrap: wrap"
# The frame of the drawings since 2026-12-29. The sidebar has both Chats and Rooms, and in the smallest window the crew is one line of faces.
# A project has the tabs Issues, Plan, Room, Pages, Settings. The older drawings keep the frame that they were approved with.
NEWEST = False
def newest(draw):
    """This drawing gets the newest frame. Every new file puts its drawings through here, at its end."""
    def drawn():
        global NEWEST
        before, NEWEST = NEWEST, True
        try: return draw()
        finally: NEWEST = before
    return drawn
PROJ = [("Claims and status", "--prog"), ("Phone app", "--rev"), ("Look and feel", "--merg"), ("GitHub", "--done")]

def sidebar(p, active, small=False, teams="", bare=False, chats=None):
    """`teams`: the menu that is open under the team's name. `bare`: the first day, with nothing in it yet. `chats`: the line Chats, and how many of them ask something."""
    row, gap, wide = ("26px", "7px", "224px") if small else ("32px", "20px", "236px")  # small: the 960 by 640 window
    def nav(key, icon, label, href, badge=""):
        on = key == active
        return (f'<a href="{href}" {"aria-current=\"page\"" if on else ""} style="display: flex; align-items: center; gap: 10px; height: {row}; padding: 0 10px; border-radius: 7px; '
                f'{"background: var(--sel); --ko: var(--sel); font-weight: 600" if on else "font-weight: 500"}">{p.ic(icon)}<span style="flex: 1">{label}</span>{badge}</a>')
    count = '<span style="min-width: 20px; box-sizing: border-box; padding: 1px 6px; border-radius: 10px; background: var(--acc); color: var(--onacc); font-size: 13px; font-weight: 700; text-align: center">4</span>'
    new = lambda n: f'<span style="font-size: 13px; color: var(--mut)">{n}</span>'
    projs = "".join(
        f'<a href="{"FlagsBoard.dc.html" if n == PROJ[0][0] else "FlagsList.dc.html"}" style="display: flex; align-items: center; gap: 10px; height: {row}; padding: 0 10px; border-radius: 7px; {"background: var(--sel); font-weight: 600" if (n == active or n == PROJ[0][0] and active in ("board","brain","plan","docs")) else ""}">'
        f'<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" style="flex: none; color: var({c})"><path d="M4.200 14.500c2.300-7.300 5-8 6.700-3.600 1.700 4.400 4.200 5.500 6.200.9.600-1.500 1.600-2.800 3.100-3.600" fill="none" stroke="currentColor" stroke-width="3.400" stroke-linecap="round"></path></svg><span>{n}</span></a>' for n, c in PROJ)
    live = [("Merino", "Working"), ("Shetland", "Working"), ("Jacob", "Waiting on you"), ("Weld", "Stuck")]
    crew = "".join(f'<a href="CrewWork.dc.html" style="display: flex; align-items: center; gap: 10px; height: {row}; padding: 0 10px; border-radius: 7px">{p.av(n,20)}<span style="flex: 1">{n}</span><span style="font-size: 13px; color: var({ {"Working":"--mut","Waiting on you":"--ask","Stuck":"--stuck"}[s] }); {"" if s=="Working" else "font-weight: 600"}">{s}</span></a>' for n, s in live)
    lab = "margin: 0; padding: 0 10px 6px; font-size: 13px; font-weight: 500; color: var(--mut)"
    if NEWEST and small:  # what each one is doing is said by the same marks as on the board, so that the color isn't alone
        marks = {"Waiting on you": p.ic("waiting", 15, "color: var(--ask)"), "Stuck": p.st("stuck", 14)}
        mark = lambda s: f'<span style="position: absolute; right: -10px; bottom: -6px; width: 18px; height: 18px; display: grid; place-items: center; border-radius: 9px; background: var(--side); --ko: var(--side)">{marks[s]}</span>' if s in marks else ""
        crew = f'<div style="display: flex; align-items: center; gap: 17px; height: 26px; padding: 0 10px">{"".join(f"<a href={chr(34)}CrewWork.dc.html{chr(34)} aria-label={chr(34)}{n}: {s}{chr(34)} style={chr(34)}position: relative; display: flex{chr(34)}>{p.av(n, 22)}{mark(s)}</a>" for n, s in live)}</div>'
    if bare:
        count, new = "", lambda n: ""
        projs = f'<button style="display: flex; align-items: center; gap: 10px; height: {row}; padding: 0 10px; border: 0; border-radius: 7px; background: none; text-align: left; font-weight: 500">{p.ic("plus")}Add a project</button>'
        crew = f'<p style="margin: 0; padding: 0 10px; line-height: {row}; color: var(--mut)">Nobody yet</p>'
    space, left, right = ("1px", "-2px", "2px") if small else ("4px", "-6px", "5px")
    if NEWEST: talks = lambda: nav("chats", "comment", "Chats", "Chats.dc.html", new("1")) + "\n" + nav("rooms", "rooms", "Rooms", "RoomAll.dc.html", new("5"))
    elif chats is not None: talks = lambda: nav("chats", "comment", "Chats", "Chats.dc.html", new(chats) if chats else "")
    else: talks = lambda: nav("rooms", "rooms", "Rooms", "Rooms.dc.html", new("5"))
    team = f'<span style="position: relative; flex: 1; display: flex"><button aria-haspopup="menu" aria-expanded="{"true" if teams else "false"}" style="display: flex; align-items: center; gap: {space}; height: 30px; margin-left: {left}; padding: 0 {right} 0 6px; border: 0; border-radius: 7px; background: {"var(--sel)" if teams else "none"}; font-size: 16px; font-weight: 700">Nonlinear<span style="display: flex; transform: rotate(90deg); color: var(--mut)">{p.ic("chevron", 13)}</span></button>{teams}</span>'
    return f"""<nav aria-label="Main" style="--ko: var(--side); flex: 1 1 {wide}; box-sizing: border-box; padding: 14px 10px; display: flex; flex-direction: column; gap: {gap}">
<div style="display: flex; align-items: center; gap: {"4px" if small else "8px"}; padding: 0 4px 0 10px">{MARK}{team}
<button aria-label="Search" style="width: 30px; height: 30px; display: grid; place-items: center; border: 0; border-radius: 7px; background: none; color: var(--mut)">{p.ic("search")}</button>
<button aria-label="New issue" style="width: 30px; height: 30px; display: grid; place-items: center; border: 1px solid var(--line); border-radius: 7px; background: var(--panel); --ko: var(--panel)">{p.ic("write")}</button></div>
<div style="display: flex; flex-direction: column; gap: 2px">
{nav("waiting","waiting","Waiting on you","WaitingAsk.dc.html",count)}
{nav("inbox","inbox","Inbox","Inbox.dc.html",new("12"))}
{nav("my","person","My issues","MyIssues.dc.html")}
{nav("list","mine","All issues","FlagsList.dc.html")}
{nav("alldocs","docs","Docs","AllDocs.dc.html")}
{talks()}
</div>
<div style="display: flex; flex-direction: column; gap: 2px"><p style="{lab}">Projects</p>{projs}</div>
<div style="display: flex; flex-direction: column; gap: 2px"><p style="{lab}">On shift now</p>{crew}</div>
<div style="margin-top: auto; display: flex; flex-direction: column; gap: 2px">
{nav("usage","stats","Usage and stats","Usage.dc.html")}
{nav("crew","crew","Crew and accounts","CrewWork.dc.html")}
{nav("trash","trash","Trash","Trash.dc.html")}
{nav("prefs","display","Preferences","Preferences.dc.html")}
</div>
</nav>"""

def main(inner):
    return f'<main style="flex: 999 1 560px; min-width: 0; box-sizing: border-box; margin: 8px 8px 8px 0; border: 1px solid var(--line); border-radius: 10px; background: var(--panel); display: flex; flex-direction: column; overflow: hidden">{inner}</main>'

BTN = "display: inline-flex; align-items: center; gap: 7px; height: 32px; padding: 0 12px; border-radius: 7px; font-weight: 600; white-space: nowrap"
PRIM = BTN + "; border: 0; background: var(--acc); color: var(--onacc); --ko: var(--acc)"
SEC = BTN + "; border: 1px solid var(--line); background: var(--card); --ko: var(--card)"

def page_edit(writer="Merino", minute=35, when="6 min ago"):
    """The last content edit, independent of checks and sharing."""
    exact = f"December 18, 2026 at 2:{minute:02} PM"
    stamp = (f'<a href="PageVersions.dc.html" title="{exact}" aria-label="{exact}, open Versions">'
             f'<time datetime="2026-12-18T14:{minute:02}:00">{when}</time></a>')
    profile = {"you": "ProfileMine", "Nora": "ProfileSeen"}.get(writer, "ProfileAgent")
    by = f'by <a href="{profile}.dc.html" style="font-weight: 500">{writer}</a>' if writer else "outside Nonlinear"
    return f'<span style="color: var(--mut)">Edited {stamp} {by}</span>'


def pagehead(title, on, tabs, right=""):
    """The head of a screen that has pages of its own. `tabs`: (key, name, where it leads)."""
    def tb(k, label, href):
        here = k == on
        return f'<a href="{href}" {"aria-current=\"page\"" if here else ""} style="display: inline-flex; align-items: center; height: 30px; padding: 0 11px; border-radius: 7px; {"background: var(--sel); font-weight: 600" if here else "color: var(--mut); font-weight: 500"}">{label}</a>'
    return f'<header style="display: flex; align-items: center; gap: 18px; min-height: 56px; box-sizing: border-box; padding: 12px 18px; border-bottom: 1px solid var(--line)"><h1 style="margin: 0; font-size: 17px; font-weight: 700; white-space: nowrap">{title}</h1><div style="display: flex; gap: 2px">{"".join(tb(*t) for t in tabs)}</div><div style="margin-left: auto">{right}</div></header>'
def crewhead(tab, right="", all_=False, small=False, tools=False):
    """`all_`: with the three pages that come later: who does what, how, and what agents are told. The older drawings don't have them. `small`: closer together, so that all of them fit the smallest window. `tools`: with the page Tools and skills, which comes later still."""
    later = [("jobs", "Who does what", "Jobs.dc.html"), ("ways", "Ways of working", "Ways.dc.html"), ("rules", "Rules", "RulePage.dc.html")] if all_ else []
    if tools: later.append(("tools", "Tools and skills", "Tools.dc.html"))
    html = pagehead("Crew and accounts", tab, [("crew", "Crew", "CrewWork.dc.html"), ("accounts", "AI accounts", "Accounts.dc.html"), *later, ("hooks", "Hooks", "Hooks.dc.html")], right)
    return html.replace("gap: 18px; min-height", "gap: 12px; min-height").replace("height: 30px; padding: 0 11px", "height: 30px; white-space: nowrap; padding: 0 6px") if small else html

def projhead(p, tab, small=False, menu=""):
    """`menu`: the menu that is open under the project's name."""
    lead = p.av("Distaff",24)
    def tb(k, label, href):
        on = k == tab
        return f'<a href="{href}" {"aria-current=\"page\"" if on else ""} style="display: inline-flex; align-items: center; height: 30px; padding: 0 11px; border-radius: 7px; {"background: var(--sel); font-weight: 600" if on else "color: var(--mut); font-weight: 500"}">{label}</a>'
    name = f'<span style="position: relative; display: block"><button aria-haspopup="menu" aria-expanded="{"true" if menu else "false"}" style="display: flex; align-items: center; gap: 4px; height: 30px; margin: 0 -5px 0 -7px; padding: 0 5px 0 7px; border: 0; border-radius: 7px; background: {"var(--sel)" if menu else "none"}; font-size: 17px; font-weight: 700">Claims and status<span style="display: flex; transform: rotate(90deg); color: var(--mut)">{p.ic("chevron", 13)}</span></button>{menu}</span>'
    faces = "" if small else f'<div style="display: flex; gap: 4px">{lead}{p.av("Merino",24)}{p.av("Jacob",24)}{p.av("Weld",24)}{p.av("Shetland",24)}</div>'
    tabs = [("issues","Issues","FlagsBoard.dc.html"), ("plan","Plan","Plan.dc.html"), ("room","Room","Rooms.dc.html"), ("docs","Pages","PageWrite.dc.html"), ("settings","Settings","ProjectSettings.dc.html")] if NEWEST else [("issues","Issues","FlagsBoard.dc.html"), ("plan","Plan","Plan.dc.html"), ("brain","Shared brain","BrainPage.dc.html"), ("docs","Docs","Docs.dc.html"), ("room","Room","Rooms.dc.html")]
    return f"""<header style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px 18px; padding: 12px 18px; border-bottom: 1px solid var(--line)">
<h1 style="margin: 0; font-size: 17px; font-weight: 700">{name}</h1>
<div style="display: flex; gap: 2px">{"".join(tb(*t) for t in tabs)}</div>
<div style="margin-left: auto; display: flex; align-items: center; gap: 12px">{faces}
<button style="{PRIM}">{p.ic("plus",16)}New issue</button></div></header>"""

def viewbar(p, on, menu=("", "")):
    """`menu` is ("filter" or "display", what is open under that button)."""
    v = lambda k, ic, l, href: f'<a href="{href}" {"aria-current=\"page\"" if k==on else ""} style="display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px; border-radius: 6px; {"background: var(--card); --ko: var(--card); box-shadow: 0 0 0 1px var(--line); font-weight: 600" if k==on else "color: var(--mut)"}">{p.ic(ic,16)}{l}</a>'
    def b(ic, l):
        if ic == menu[0]:
            return f'<span style="position: relative"><button aria-expanded="true" style="--ko: var(--sel); display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 10px; border: 0; border-radius: 7px; background: var(--sel); font-weight: 600">{p.ic(ic,16)}{l}</button>{menu[1]}</span>'
        return f'<button style="display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 10px; border: 0; border-radius: 7px; background: none; color: var(--mut); font-weight: 500">{p.ic(ic,16)}{l}</button>'
    return f"""<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 10px 18px">
<div style="--ko: var(--well); display: flex; gap: 2px; padding: 2px; border-radius: 8px; background: var(--well)">{v("board","board","Board","FlagsBoard.dc.html")}{v("list","list","List","FlagsList.dc.html")}{v("calendar","calendar","Calendar","FlagsBoard.dc.html")}{v("table","table","Table","FlagsBoard.dc.html")}</div>
<div style="margin-left: auto; display: flex; gap: 2px">{b("filter","Filter")}{b("display","Display")}</div></div>"""

# ---------- what the screens of stage 1b share ----------
WINDOW = "box-sizing: border-box; position: relative; height: 100vh; overflow: hidden; display: flex"  # the window itself: what lies over it is cut at its edges
def kbd(*keys):
    """Keys to press, each on a cap of its own."""
    return '<span style="flex: none; display: inline-flex; gap: 3px">' + "".join(f'<kbd style="box-sizing: border-box; min-width: 20px; padding: 0 5px; border: 1px solid var(--line); border-radius: 5px; background: var(--card); font: inherit; font-size: 13px; font-weight: 500; line-height: 18px; text-align: center; color: var(--mut)">{k}</kbd>' for k in keys) + "</span>"
def wave(c, size=16):
    """A project's mark."""
    return f'<svg width="{size}" height="{size}" viewBox="0 0 24 24" aria-hidden="true" style="flex: none; color: var({c})"><path d="M4.2 14.5c2.3-7.3 5-8 6.7-3.6 1.7 4.4 4.2 5.5 6.2.9.6-1.5 1.6-2.8 3.1-3.6" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round"></path></svg>'

# Flags: why an issue needs a look. In this order, on a card, in a row, in the filter and in the command menu.
# key: (icon, color, name)
FLAGS = {
 "stuck": ("", "--stuck", "Stuck"),
 "waiting": ("waiting", "--ask", "Waiting on you"),
 "check": ("seal", "--merg", "Needs your check"),
 "nobody": ("nobody", "--prog", "Needs somebody"),  # in review, and nobody looks after it
 "quiet": ("quiet", "--prog", "Quiet"),
 "blocked": ("blocked", "--mut", "Blocked"),
 "same": ("same", "--mut", "Same files"),
 "overdue": ("calendar", "--prog", "Overdue"),
 "yours": ("flag", "--ink", "Flagged by you"),
}
def flagmark(p, key, size=15):
    ic, c, _ = FLAGS[key]
    return p.st("stuck", size) if key == "stuck" else p.ic(ic, size, f"color: var({c})")
def flag(p, key, text="", tinted=False):
    """A flag's mark and its word. On a tinted ground only the mark has the color."""
    _, c, name = FLAGS[key]
    return f'<span style="display: inline-flex; align-items: center; gap: 5px; font-size: 13px; font-weight: {500 if c == "--mut" else 600}; white-space: nowrap; color: var({"--ink" if tinted and c != "--mut" else c})">{flagmark(p, key)}{text or name}</span>'
def moreflags(n, on=False, tight=False):
    look = "border: 1px solid var(--ink); color: var(--ink)" if on else "border: 1px solid var(--line); color: var(--mut)"
    return f'<span role="button" tabindex="0" aria-label="{n} more, show all" style="box-sizing: border-box; height: 20px; padding: 0 {3 if tight else 6}px; {look}; border-radius: 6px; font-size: 13px; font-weight: 600; line-height: 18px">+{n}</span>'

POP = "--ko: var(--card); box-sizing: border-box; padding: 6px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); box-shadow: 0 10px 28px rgba(10, 14, 20, .16)"
def menuline(lead, t, right="", on=False, extra=""):
    """One line of a menu. `on` is the one that the keyboard or the pointer is at."""
    return f'<button style="display: flex; align-items: center; gap: 10px; width: 100%; min-height: 32px; box-sizing: border-box; padding: 4px 9px; border: 0; border-radius: 6px; text-align: left; background: {"var(--sel); --ko: var(--sel)" if on else "none"}; {extra}">{lead}<span style="flex: 1; min-width: 0; font-weight: 500">{t}</span>{right}</button>'
def tick(p, on, size=16):
    """A box to tick."""
    if not on: return f'<span role="checkbox" aria-checked="false" style="flex: none; box-sizing: border-box; width: {size}px; height: {size}px; border: 1.5px solid var(--mut); border-radius: 4px"></span>'
    return f'<span role="checkbox" aria-checked="true" style="--ko: var(--acc); flex: none; width: {size}px; height: {size}px; display: grid; place-items: center; border-radius: 4px; background: var(--acc); color: var(--onacc)">{p.ic("check",size-2)}</span>'
def veil(inner, top, pad=24):
    """A small window over the screen it belongs to."""
    return f'<div style="position: absolute; inset: 0; z-index: 3; box-sizing: border-box; padding: {top}px {pad}px 24px; display: flex; justify-content: center; align-items: flex-start; background: rgba(10, 14, 20, .34)">{inner}</div>'
def dialog(label, wide, inner):
    return f'<section role="dialog" aria-label="{label}" style="--ko: var(--card); box-sizing: border-box; width: {wide}px; max-width: 100%; border: 1px solid var(--line); border-radius: 12px; background: var(--card); box-shadow: 0 24px 64px rgba(10, 14, 20, .3)">{inner}</section>'
