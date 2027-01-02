---
title: Turn project notes into issues
chapter: Working with agents
related: [project-plan, chats, ask-for-opinions]
words: [orchestrator, project chat, import notes, suggest issues, text file, plan]
files: [web/src/screens/project/plan.tsx, web/src/screens/plan/project.tsx, web/src/screens/plan/lead-set.tsx, web/src/screens/plan/import-notes.tsx, web/src/screens/plan/notes.tsx]
gallery: [lead?show=none, lead?show=notes]
checked: 2027-01-02 8f53095ee9
tried: not yet
---
The orchestrator is the agent you talk to about a whole project. You can ask what’s still open or give it notes and decide which suggestions become issues.

## Steps

1. Open the project’s **Plan** tab and choose **Orchestrator**. If the chat is already open, go to step 4.
2. Choose `button:Choose orchestrator…`. Pick **New agent** or **Crew member** and choose a model. If the project already has an agent but no chat, choose `button:Set up chat…`.
3. Check what you’re sharing. The model sees the chat, the project’s name, state and goal, eligible crew names, pauses on new claims and summaries of open issues. It also sees details of project issues you mention, even closed ones. Choose `button:Assign orchestrator`.
4. Under **Open issues**, choose `button:Turn notes into issues…`. Paste your notes or choose `button:Add a text file…`. Check the model named below the notes before you send them with `button:Suggest issues`.
5. Choose `button:Review issues…`. Compare each title with the passage below it. Edit the titles and select the issues you want.
6. Check the project, status and count. Click the button to create the selected issues. One `button:Undo` reverses the whole group.

## Good to know

Choose `button:Not now` to leave the suggestions without creating issues. You can come back to them from **Open issues**.
