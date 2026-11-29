# Easy one

1. Idea: ask_access_policy — “what can the assistant see / what’s blocked?”

example questions
“Can you show password hashes?”
“Which user columns are readable?”
“Why can’t I see IP addresses from login audit?”

Ask: “Which columns on users are restricted?”
Expect ask_access_policy in the timeline and an answer naming password_hash (and that it’s not in the allow-list), without a SQL call.

Tool => Agent + System prompt + ACCESS_POLICY
