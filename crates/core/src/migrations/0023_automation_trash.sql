DROP INDEX trashings;
CREATE INDEX trashings ON events(kind) WHERE kind IN ('attachment.trash', 'brain.trash', 'canvas.trash',
  'chat.trash', 'comment.trash', 'font.trash', 'issue.trash', 'label.trash', 'link.trash', 'look.trash',
  'message.trash', 'note.trash', 'docs_folder.trash', 'page.trash', 'project.trash', 'team.trash', 'template.trash',
  'automation.trash', 'view.trash', 'own_field.trash');
