//! Admission only. The account stand-ins also exercise routing, decisions,
//! the order of events and the state saved at the end of the turn.
use serde_json::json;

use super::{claude, codex};

// Columns are Just talk and Work in a project, before matching the step ID.
const BOTH: [bool; 2] = [true, true];
const TALK: [bool; 2] = [true, false];
const WORK: [bool; 2] = [false, true];
const STOP: [bool; 2] = [false, false];

#[test]
fn claude_events() {
    let system = |kind| json!({"type":"system","subtype":kind});
    let block = |kind| json!({"type":"assistant","message":{"content":[{"type":kind}]}});
    let event = |kind| json!({"type":"stream_event","event":{"type":kind}});
    let delta = |kind| json!({"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":kind}}});
    for (line, expected) in [
        (json!({}), TALK),
        (json!({"type":"future"}), TALK),
        (json!({"type":"progress"}), TALK),
        (json!({"type":"keep_alive"}), BOTH),
        (json!({"type":"rate_limit_event"}), BOTH),
        (json!({"type":"result"}), BOTH),
        (system("init"), STOP),
        (system("compact_boundary"), BOTH),
        (system("api_retry"), BOTH),
        (system("status"), BOTH),
        (
            json!({"type":"system","subtype":"status","permissionMode":"auto"}),
            STOP,
        ),
        (system("hook_started"), STOP),
        (system("task_started"), STOP),
        (system("task_progress"), STOP),
        (system("task_notification"), STOP),
        (system("task_updated"), STOP),
        (system("background_tasks_changed"), STOP),
        (system("files_persisted"), STOP),
        (system("elicitation_complete"), STOP),
        (system("local_command_output"), STOP),
        (
            json!({"type":"control_request","request":{"subtype":"can_use_tool"}}),
            WORK,
        ),
        (json!({"type":"tool_progress"}), WORK),
        (json!({"type":"tool_use_summary"}), WORK),
        (json!({"type":"user","message":{"content":"words"}}), TALK),
        (
            json!({"type":"user","message":{"content":[{"type":"tool_result"}]}}),
            WORK,
        ),
        (
            json!({"type":"user","message":{"content":[{"type":"unexpected"}]}}),
            TALK,
        ),
        (
            json!({"type":"future","parts":[{"type":"MCPToolCall"}]}),
            STOP,
        ),
        (block("text"), BOTH),
        (block("thinking"), BOTH),
        (block("redacted_thinking"), BOTH),
        (block("tool_use"), WORK),
        (block("server_tool_use"), STOP),
        (block("code_execution"), STOP),
        (block("mcp_tool_use"), STOP),
        (block("mcp_tool_result"), STOP),
        (block("web_search_tool_result"), STOP),
        (block("code_execution_tool_result"), STOP),
        (event("message_start"), BOTH),
        (event("message_stop"), BOTH),
        (event("message_delta"), BOTH),
        (event("content_block_stop"), BOTH),
        (event("error"), BOTH),
        (event("unknown"), TALK),
        (
            json!({"type":"stream_event","event":{"type":"content_block_start","content_block":{"type":"server_tool_use"}}}),
            STOP,
        ),
        (delta("text_delta"), BOTH),
        (delta("thinking_delta"), BOTH),
        (delta("signature_delta"), BOTH),
        (delta("citations_delta"), BOTH),
        (delta("input_json_delta"), WORK),
        (delta("future"), TALK),
    ] {
        assert_eq!(
            [false, true].map(|work| claude::allowed(&line, work, &json!("default"))),
            expected,
            "{line}"
        );
    }
}

#[test]
fn codex_events() {
    let event = |method| json!({"method":method,"params":{}});
    let item = |kind| json!({"method":"item/started","params":{"item":{"type":kind}}});
    let raw = |kind| json!({"method":"rawResponseItem/completed","params":{"item":{"type":kind}}});
    let ask = |method| json!({"id":1,"method":method,"params":{}});
    for (line, expected) in [
        (event("future"), TALK),
        (
            json!({"method":"future","params":{"parts":[{"type":"file_change"}]}}),
            STOP,
        ),
        (event("account/updated"), BOTH),
        (event("account/rateLimits/updated"), BOTH),
        (event("configWarning"), BOTH),
        (event("deprecationNotice"), BOTH),
        (event("serverRequest/resolved"), BOTH),
        (event("thread/started"), BOTH),
        (event("thread/status/changed"), BOTH),
        (event("thread/name/updated"), BOTH),
        (event("thread/tokenUsage/updated"), BOTH),
        (event("thread/compacted"), BOTH),
        (event("turn/started"), BOTH),
        (event("turn/completed"), BOTH),
        (event("turn/diff/updated"), WORK),
        (event("turn/plan/updated"), BOTH),
        (event("model/rerouted"), BOTH),
        (event("error"), BOTH),
        (event("item/agentMessage/delta"), BOTH),
        (event("item/plan/delta"), STOP),
        (event("item/reasoning/summaryPartAdded"), BOTH),
        (event("item/reasoning/summaryTextDelta"), BOTH),
        (event("item/reasoning/textDelta"), BOTH),
        (item("agentMessage"), BOTH),
        (item("userMessage"), BOTH),
        (item("reasoning"), BOTH),
        (
            json!({"method":"item/completed","params":{"item":{"type":"contextCompaction","id":"one"}}}),
            BOTH,
        ),
        (
            json!({"method":"item/completed","params":{"item":{"type":"contextCompaction","id":"one","command":"run"}}}),
            STOP,
        ),
        (item("commandExecution"), WORK),
        (item("fileChange"), WORK),
        (ask("item/commandExecution/requestApproval"), WORK),
        (ask("item/fileChange/requestApproval"), WORK),
        (event("item/commandExecution/outputDelta"), WORK),
        (event("item/fileChange/outputDelta"), WORK),
        (
            json!({"method":"item/completed","params":{"item":{"type":"agentMessage","text":"command"}}}),
            BOTH,
        ),
        (
            json!({"method":"rawResponseItem/completed","params":{"item":{"type":"configuration_update","reasoning":{"effort":"low"}}}}),
            BOTH,
        ),
        (raw("message"), BOTH),
        (raw("reasoning"), BOTH),
        (raw("function_call"), STOP),
        (raw("function_call_output"), STOP),
        (item("collabToolCall"), STOP),
        (item("mcpToolCall"), STOP),
        (event("hook/started"), STOP),
        (event("hook/completed"), STOP),
        (event("command/exec/outputDelta"), STOP),
        (event("thread/realtime/started"), STOP),
        (event("thread/backgroundTerminals/list"), STOP),
        (event("thread/backgroundTerminals/terminate"), STOP),
        (event("mcpServer/startupStatus/updated"), STOP),
        (ask("unknown"), STOP),
    ] {
        assert_eq!(
            [false, true].map(|work| codex::scope(&line, work).is_some()),
            expected,
            "{line}"
        );
    }
}
