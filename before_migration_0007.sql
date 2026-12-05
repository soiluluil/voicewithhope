PRAGMA defer_foreign_keys=TRUE;
CREATE TABLE IF NOT EXISTS "d1_migrations"(
		id         INTEGER PRIMARY KEY AUTOINCREMENT,
		name       TEXT UNIQUE,
		applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
);
INSERT INTO "d1_migrations" ("id","name","applied_at") VALUES(1,'0001_initial_schema.sql','2026-11-10 05:26:45');
INSERT INTO "d1_migrations" ("id","name","applied_at") VALUES(2,'0002_login_rate_limits.sql','2026-11-10 05:26:46');
INSERT INTO "d1_migrations" ("id","name","applied_at") VALUES(3,'0003_add_missing_application_tables.sql','2026-11-10 05:26:46');
INSERT INTO "d1_migrations" ("id","name","applied_at") VALUES(4,'0004_add_admin_profile_fields.sql','2026-11-10 05:26:46');
INSERT INTO "d1_migrations" ("id","name","applied_at") VALUES(5,'0005_add_missing_indexes.sql','2026-11-10 05:26:46');
INSERT INTO "d1_migrations" ("id","name","applied_at") VALUES(6,'0006_add_admin_login_events.sql','2026-11-10 05:26:47');
CREATE TABLE posts (
 id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, category TEXT NOT NULL,
 summary TEXT NOT NULL, body TEXT NOT NULL, image_url TEXT DEFAULT '',
 published INTEGER DEFAULT 1, created_at TEXT NOT NULL, images_json TEXT NOT NULL DEFAULT '[]'
);
INSERT INTO "posts" ("id","title","category","summary","body","image_url","published","created_at","images_json") VALUES(1,'A voice can start a movement','Community','A space for stories, awareness and constructive action.','Voice With Hope brings people together around human dignity, equality and peaceful civic participation. We share verified information, listen to communities and encourage respectful action.','',1,'2026-11-07T14:47:44.475616+00:00','[]');
INSERT INTO "posts" ("id","title","category","summary","body","image_url","published","created_at","images_json") VALUES(2,'3456789','Community','sdrftbynsdfghjk','sedrctvbyertyunimxerctvbynu','',1,'2026-11-11T21:03:18.753Z','[]');
INSERT INTO "posts" ("id","title","category","summary","body","image_url","published","created_at","images_json") VALUES(5,'wzexrctvbyunim','Community','zxcvbnmdfghjk','wertyuiwxecrtvbynumi','https://static.euronews.com/articles/stories/06/02/77/18/1200x675_cmsv2_92db91a8-434d-53a8-9a10-abbee5fdede5-6027718.jpg',1,'2026-11-11T21:11:47.890Z','[]');
CREATE TABLE issues (
 id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, region TEXT NOT NULL,
 category TEXT NOT NULL, description TEXT NOT NULL, status TEXT DEFAULT 'pending',
 votes INTEGER DEFAULT 0, created_at TEXT NOT NULL
);
INSERT INTO "issues" ("id","title","region","category","description","status","votes","created_at") VALUES(2,'Online safety and digital rights','Global','Digital rights','Communities deserve safer digital spaces, privacy and access to trustworthy information.','approved',5,'2026-11-07T14:47:44.475616+00:00');
INSERT INTO "issues" ("id","title","region","category","description","status","votes","created_at") VALUES(3,'Right to vote','China','Human rights','It''s important for democracy nation','approved',0,'2026-11-11T21:05:44.707Z');
INSERT INTO "issues" ("id","title","region","category","description","status","votes","created_at") VALUES(4,'D tu cho do','Goa','Human rights','So di ek еж их ох их еж сию ехать','approved',0,'2026-11-11T21:07:14.538Z');
INSERT INTO "issues" ("id","title","region","category","description","status","votes","created_at") VALUES(5,'Мгьззжщх','Ршьз','Human rights','Кем злодей to ter u v gi iovtu9h5','approved',0,'2026-11-11T21:07:29.599Z');
CREATE TABLE votes (
 id INTEGER PRIMARY KEY AUTOINCREMENT, issue_id INTEGER NOT NULL,
 voter_hash TEXT NOT NULL, created_at TEXT NOT NULL,
 UNIQUE(issue_id,voter_hash), FOREIGN KEY(issue_id) REFERENCES issues(id)
);
INSERT INTO "votes" ("id","issue_id","voter_hash","created_at") VALUES(1,2,'a0e7f3a9f9fdcb7e2ff8578717a40bee95c4b63e6d490fb643929367cfe5f1cf','2026-11-07T15:31:17.792335+00:00');
INSERT INTO "votes" ("id","issue_id","voter_hash","created_at") VALUES(2,2,'-KmW7ncBH8mEZS9qwVCyABO0ZenF6KKumN8EVF6jcqk','2026-11-10T12:21:57.117Z');
INSERT INTO "votes" ("id","issue_id","voter_hash","created_at") VALUES(3,2,'JI3gC7mGdvjZPPsQQyaNtmva1IRio77AgQn_iBI-0Hg','2026-11-11T14:41:25.490Z');
INSERT INTO "votes" ("id","issue_id","voter_hash","created_at") VALUES(6,2,'Uxo6YwGxTsf7KFYJiXm0ZEQa1K9dhiBrJn8vQ8lFuXg','2026-11-11T19:25:04.420Z');
INSERT INTO "votes" ("id","issue_id","voter_hash","created_at") VALUES(7,2,'9aci7RYUqk0TN_ss_0yaGPCFVwO4IZJqAi7IVtw7OZ8','2026-11-11T21:23:04.099Z');
CREATE TABLE subscribers (
 id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL UNIQUE, region TEXT DEFAULT '',
 created_at TEXT NOT NULL, email_opt_in INTEGER NOT NULL DEFAULT 0, unsubscribe_token TEXT DEFAULT ''
);
INSERT INTO "subscribers" ("id","email","region","created_at","email_opt_in","unsubscribe_token") VALUES(1,'33102soil@gmail.com','India','2026-11-11T21:04:09.051Z',1,'71c853e6-9a48-498a-a641-b3ec3c3cf3ef86517293-5c11-4c68-8a2a-3d474e96f94c');
CREATE TABLE admins (
 id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
 role TEXT NOT NULL DEFAULT 'editor', active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, last_login TEXT
, permissions TEXT NOT NULL DEFAULT '[]', profile_image_url TEXT NOT NULL DEFAULT '');
INSERT INTO "admins" ("id","username","password_hash","role","active","created_at","last_login","permissions","profile_image_url") VALUES(3,'superadmin','pbkdf2_sha256$100000$Pq0dOO_Tzs1fzfZBM0-QIQ$yNJTn4Prw872H5MupmrAnf15jlW-h1LhrKVevZoyUPg','super_admin',1,'2026-11-08T10:22:46.243998+00:00','2026-11-11T20:53:41.054Z','[]','3-a20afb3abadf48cf959dfdddd85a76e5.jpg');
CREATE TABLE audit_logs (
 id INTEGER PRIMARY KEY AUTOINCREMENT, admin_id INTEGER, username TEXT, action TEXT NOT NULL,
 details TEXT DEFAULT '', created_at TEXT NOT NULL
);
CREATE TABLE analytics_events (
 id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT NOT NULL, page TEXT NOT NULL,
 source TEXT NOT NULL DEFAULT 'direct', created_at TEXT NOT NULL
);
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(1,'2f95c4ff-4ede-41ca-8be0-ffd338216346','/','direct','2026-11-10T12:21:19.637Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(2,'2f95c4ff-4ede-41ca-8be0-ffd338216346','/','direct','2026-11-10T12:21:32.914Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(3,'2f95c4ff-4ede-41ca-8be0-ffd338216346','/donate','direct','2026-11-10T12:22:28.610Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(4,'2f95c4ff-4ede-41ca-8be0-ffd338216346','/','direct','2026-11-10T12:22:37.980Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(5,'c255cdac-d658-48fe-818d-e94daed20541','/','direct','2026-11-10T16:22:56.705Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(6,'c255cdac-d658-48fe-818d-e94daed20541','/','direct','2026-11-10T16:23:40.589Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(7,'c255cdac-d658-48fe-818d-e94daed20541','/','direct','2026-11-10T16:23:58.431Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(8,'e8fa8a58-7919-49d3-bdeb-8822ced1d250','/','direct','2026-11-10T18:35:19.008Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(9,'3f9c4cf8-58ec-4967-9912-8c2dd9878bda','/','direct','2026-11-11T10:41:56.245Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(10,'f08888f5-2f56-4e7e-b66e-4a572794decd','/','direct','2026-11-11T10:41:56.562Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(11,'e9acda9a-4aaf-4d8e-b0bf-d06e8e6e7637','/','direct','2026-11-11T14:40:59.885Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(12,'e9acda9a-4aaf-4d8e-b0bf-d06e8e6e7637','/','direct','2026-11-11T14:42:58.641Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(13,'e9acda9a-4aaf-4d8e-b0bf-d06e8e6e7637','/','direct','2026-11-11T14:43:26.861Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(14,'e9acda9a-4aaf-4d8e-b0bf-d06e8e6e7637','/','referral','2026-11-11T14:43:41.512Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(15,'e9acda9a-4aaf-4d8e-b0bf-d06e8e6e7637','/donate','referral','2026-11-11T14:43:44.501Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(16,'e9acda9a-4aaf-4d8e-b0bf-d06e8e6e7637','/','referral','2026-11-11T14:44:52.762Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(17,'e9acda9a-4aaf-4d8e-b0bf-d06e8e6e7637','/donate','referral','2026-11-11T14:45:46.270Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(18,'e9acda9a-4aaf-4d8e-b0bf-d06e8e6e7637','/','referral','2026-11-11T14:46:03.491Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(19,'e9acda9a-4aaf-4d8e-b0bf-d06e8e6e7637','/','referral','2026-11-11T14:46:05.403Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(20,'dd7bf478-dc93-40a9-9d04-6c9ab82145b0','/','referral','2026-11-11T14:49:48.140Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(21,'dd7bf478-dc93-40a9-9d04-6c9ab82145b0','/','referral','2026-11-11T15:00:36.213Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(22,'dd7bf478-dc93-40a9-9d04-6c9ab82145b0','/','referral','2026-11-11T15:01:33.665Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(23,'dd7bf478-dc93-40a9-9d04-6c9ab82145b0','/donate','referral','2026-11-11T15:01:54.365Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(24,'4a7ef1ec-46f4-461a-a9b1-0125a6446fb3','/donate','referral','2026-11-11T15:04:52.851Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(25,'4a7ef1ec-46f4-461a-a9b1-0125a6446fb3','/','referral','2026-11-11T15:04:58.890Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(26,'4a7ef1ec-46f4-461a-a9b1-0125a6446fb3','/','referral','2026-11-11T15:05:26.163Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(27,'4a7ef1ec-46f4-461a-a9b1-0125a6446fb3','/','referral','2026-11-11T15:18:46.108Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(28,'4a7ef1ec-46f4-461a-a9b1-0125a6446fb3','/','referral','2026-11-11T15:19:45.137Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(29,'b1841b9a-b548-48cb-9c8f-a445f5c6cb59','/','direct','2026-11-11T17:01:59.625Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(30,'7048fc89-1c34-4d35-a7ce-590427a74a74','/','referral','2026-11-11T17:45:08.974Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(31,'a6f9e086-5dc2-4fc3-89cc-ce64942345c1','/','direct','2026-11-11T17:45:09.057Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(32,'a6f9e086-5dc2-4fc3-89cc-ce64942345c1','/','direct','2026-11-11T17:45:11.464Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(33,'a6f9e086-5dc2-4fc3-89cc-ce64942345c1','/','direct','2026-11-11T17:45:28.964Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(34,'a6f9e086-5dc2-4fc3-89cc-ce64942345c1','/','direct','2026-11-11T17:48:13.226Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(35,'a6f9e086-5dc2-4fc3-89cc-ce64942345c1','/','direct','2026-11-11T18:33:07.406Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(36,'a6f9e086-5dc2-4fc3-89cc-ce64942345c1','/','direct','2026-11-11T18:34:33.636Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(37,'a6f9e086-5dc2-4fc3-89cc-ce64942345c1','/','direct','2026-11-11T18:34:34.541Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(38,'a6f9e086-5dc2-4fc3-89cc-ce64942345c1','/','direct','2026-11-11T18:35:10.582Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(39,'a6f9e086-5dc2-4fc3-89cc-ce64942345c1','/','direct','2026-11-11T18:35:11.137Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(40,'47e3ee39-3687-4db2-8647-6e70e959fd28','/','direct','2026-11-11T18:35:14.093Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(41,'0a8e034c-4413-4c6d-a7c7-5adf75ce26cf','/','direct','2026-11-11T19:20:26.146Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(42,'cf76a88a-3669-4bd1-a58c-e2551e3d0b7a','/','referral','2026-11-11T19:20:48.300Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(43,'cf76a88a-3669-4bd1-a58c-e2551e3d0b7a','/','referral','2026-11-11T19:22:35.750Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(44,'cf76a88a-3669-4bd1-a58c-e2551e3d0b7a','/','referral','2026-11-11T19:23:11.991Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(45,'cf76a88a-3669-4bd1-a58c-e2551e3d0b7a','/','referral','2026-11-11T19:23:19.924Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(46,'e6c13284-3bc4-49f7-b36c-5f9436aa69f2','/','direct','2026-11-11T19:23:56.529Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(47,'e6c13284-3bc4-49f7-b36c-5f9436aa69f2','/donate','direct','2026-11-11T19:25:53.793Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(48,'e6c13284-3bc4-49f7-b36c-5f9436aa69f2','/','direct','2026-11-11T19:26:58.098Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(49,'2f90d80d-f266-40e3-b265-f4a469b658d6','/','direct','2026-11-11T20:56:11.925Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(50,'2f90d80d-f266-40e3-b265-f4a469b658d6','/','direct','2026-11-11T20:56:28.790Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(51,'2f90d80d-f266-40e3-b265-f4a469b658d6','/','direct','2026-11-11T21:00:13.337Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(52,'2f90d80d-f266-40e3-b265-f4a469b658d6','/','direct','2026-11-11T21:03:37.138Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(53,'2f90d80d-f266-40e3-b265-f4a469b658d6','/','direct','2026-11-11T21:06:36.976Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(54,'2f90d80d-f266-40e3-b265-f4a469b658d6','/','direct','2026-11-11T21:08:16.751Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(55,'2f90d80d-f266-40e3-b265-f4a469b658d6','/','direct','2026-11-11T21:10:16.228Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(56,'2f90d80d-f266-40e3-b265-f4a469b658d6','/','direct','2026-11-11T21:10:56.671Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(57,'2f90d80d-f266-40e3-b265-f4a469b658d6','/','direct','2026-11-11T21:11:58.294Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(58,'2f90d80d-f266-40e3-b265-f4a469b658d6','/','direct','2026-11-11T21:14:54.748Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(59,'2f90d80d-f266-40e3-b265-f4a469b658d6','/','direct','2026-11-11T21:15:06.906Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(60,'2f90d80d-f266-40e3-b265-f4a469b658d6','/','direct','2026-11-11T21:15:51.328Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(61,'2f90d80d-f266-40e3-b265-f4a469b658d6','/','direct','2026-11-11T21:19:43.652Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(62,'2f90d80d-f266-40e3-b265-f4a469b658d6','/','direct','2026-11-11T21:21:25.133Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(63,'2f90d80d-f266-40e3-b265-f4a469b658d6','/','direct','2026-11-11T21:22:02.857Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(64,'2f90d80d-f266-40e3-b265-f4a469b658d6','/','direct','2026-11-11T21:22:44.213Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(65,'2f90d80d-f266-40e3-b265-f4a469b658d6','/','direct','2026-11-11T21:22:54.839Z');
INSERT INTO "analytics_events" ("id","session_id","page","source","created_at") VALUES(66,'2f90d80d-f266-40e3-b265-f4a469b658d6','/','direct','2026-11-11T21:23:23.072Z');
CREATE TABLE platform_settings (key TEXT PRIMARY KEY,value TEXT NOT NULL);
INSERT INTO "platform_settings" ("key","value") VALUES('maintenance_mode','0');
INSERT INTO "platform_settings" ("key","value") VALUES('announcement','');
INSERT INTO "platform_settings" ("key","value") VALUES('global_theme','{"theme":"original","mode":"light","accent_color":"#8c0303"}');
INSERT INTO "platform_settings" ("key","value") VALUES('homepage_visual','{"mode":"fixed","image_url":"https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=Manrope:wght@400;500;600;700;800&family=Space+Grotesk:wght@400;500;600;700&display=swap''"}');
INSERT INTO "platform_settings" ("key","value") VALUES('social_bluesky_enabled','1');
INSERT INTO "platform_settings" ("key","value") VALUES('social_mastodon_enabled','1');
INSERT INTO "platform_settings" ("key","value") VALUES('social_pulse_enabled','1');
INSERT INTO "platform_settings" ("key","value") VALUES('hope_ai_enabled','0');
INSERT INTO "platform_settings" ("key","value") VALUES('community_visual','{"image_url":"https://images.csmonitor.com/csm/2020/06/CYPRUS.jpg?alias=standard_900x600nc"}');
INSERT INTO "platform_settings" ("key","value") VALUES('stories_visual','{"image_url":"https://media.cnn.com/api/v1/images/stellar/prod/230309122125-03-protests-istanbul-int-womens-day.jpg?c=original"}');
INSERT INTO "platform_settings" ("key","value") VALUES('donate_visual','{"image_url":"https://images.euronews.com/articles/stories/08/22/29/92/1536x864_cmsv2_05df5bdc-1c5f-5706-9a7d-1172cdf84b65-8222992.jpg"}');
CREATE TABLE security_state (key TEXT PRIMARY KEY,value TEXT NOT NULL);
INSERT INTO "security_state" ("key","value") VALUES('lockdown','0');
CREATE TABLE newsletter_delivery_logs (
 id INTEGER PRIMARY KEY AUTOINCREMENT, post_id INTEGER, recipient_count INTEGER NOT NULL,
 success_count INTEGER NOT NULL, failed_count INTEGER NOT NULL, created_at TEXT NOT NULL
);
INSERT INTO "newsletter_delivery_logs" ("id","post_id","recipient_count","success_count","failed_count","created_at") VALUES(1,NULL,1,0,1,'2026-11-07T15:46:04.888335+00:00');
INSERT INTO "newsletter_delivery_logs" ("id","post_id","recipient_count","success_count","failed_count","created_at") VALUES(2,NULL,1,0,1,'2026-11-07T15:57:42.009027+00:00');
INSERT INTO "newsletter_delivery_logs" ("id","post_id","recipient_count","success_count","failed_count","created_at") VALUES(3,NULL,1,0,1,'2026-11-07T16:42:05.922400+00:00');
INSERT INTO "newsletter_delivery_logs" ("id","post_id","recipient_count","success_count","failed_count","created_at") VALUES(4,NULL,1,0,1,'2026-11-07T16:55:06.157954+00:00');
INSERT INTO "newsletter_delivery_logs" ("id","post_id","recipient_count","success_count","failed_count","created_at") VALUES(5,NULL,1,0,1,'2026-11-07T17:17:42.095691+00:00');
INSERT INTO "newsletter_delivery_logs" ("id","post_id","recipient_count","success_count","failed_count","created_at") VALUES(6,NULL,1,0,1,'2026-11-07T17:18:09.126634+00:00');
INSERT INTO "newsletter_delivery_logs" ("id","post_id","recipient_count","success_count","failed_count","created_at") VALUES(7,NULL,1,0,1,'2026-11-07T17:24:06.329421+00:00');
INSERT INTO "newsletter_delivery_logs" ("id","post_id","recipient_count","success_count","failed_count","created_at") VALUES(8,NULL,1,0,1,'2026-11-08T14:53:07.248736+00:00');
INSERT INTO "newsletter_delivery_logs" ("id","post_id","recipient_count","success_count","failed_count","created_at") VALUES(9,NULL,1,0,1,'2026-11-08T14:53:45.517697+00:00');
INSERT INTO "newsletter_delivery_logs" ("id","post_id","recipient_count","success_count","failed_count","created_at") VALUES(10,NULL,1,0,1,'2026-11-08T14:54:20.854933+00:00');
INSERT INTO "newsletter_delivery_logs" ("id","post_id","recipient_count","success_count","failed_count","created_at") VALUES(11,NULL,2,0,2,'2026-11-08T17:04:09.280382+00:00');
INSERT INTO "newsletter_delivery_logs" ("id","post_id","recipient_count","success_count","failed_count","created_at") VALUES(12,NULL,2,0,2,'2026-11-08T17:10:09.493483+00:00');
INSERT INTO "newsletter_delivery_logs" ("id","post_id","recipient_count","success_count","failed_count","created_at") VALUES(13,NULL,2,0,2,'2026-11-08T17:14:09.651794+00:00');
INSERT INTO "newsletter_delivery_logs" ("id","post_id","recipient_count","success_count","failed_count","created_at") VALUES(14,NULL,2,0,2,'2026-11-08T17:19:09.833084+00:00');
INSERT INTO "newsletter_delivery_logs" ("id","post_id","recipient_count","success_count","failed_count","created_at") VALUES(15,NULL,2,0,2,'2026-11-08T17:27:00.434596+00:00');
INSERT INTO "newsletter_delivery_logs" ("id","post_id","recipient_count","success_count","failed_count","created_at") VALUES(16,5,2,0,2,'2026-11-08T17:33:53.549375+00:00');
INSERT INTO "newsletter_delivery_logs" ("id","post_id","recipient_count","success_count","failed_count","created_at") VALUES(17,6,2,0,2,'2026-11-08T17:33:53.594413+00:00');
INSERT INTO "newsletter_delivery_logs" ("id","post_id","recipient_count","success_count","failed_count","created_at") VALUES(18,7,2,0,2,'2026-11-08T17:35:43.665856+00:00');
CREATE TABLE broadcasts (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 title TEXT NOT NULL,
 description TEXT NOT NULL DEFAULT '',
 thumbnail_url TEXT NOT NULL DEFAULT '',
 mode TEXT NOT NULL DEFAULT 'external',
 provider TEXT NOT NULL DEFAULT '',
 embed_url TEXT NOT NULL DEFAULT '',
 playback_url TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','scheduled','live','ended','archived')),
 scheduled_at TEXT,
 ends_at TEXT,
 started_at TEXT,
 ended_at TEXT,
 recording_url TEXT NOT NULL DEFAULT '',
 chat_enabled INTEGER NOT NULL DEFAULT 0,
 viewer_count INTEGER NOT NULL DEFAULT 0,
 created_by INTEGER,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL
);
INSERT INTO "broadcasts" ("id","title","description","thumbnail_url","mode","provider","embed_url","playback_url","status","scheduled_at","ends_at","started_at","ended_at","recording_url","chat_enabled","viewer_count","created_by","created_at","updated_at") VALUES(1,'dfghjk','ss4dfi0o-fghjk','','direct','youtube','','','live','2026-11-11T20:59:00.000Z',NULL,'2026-11-11T20:59:56.838Z',NULL,'',1,0,3,'2026-11-11T20:57:54.979Z','2026-11-11T20:59:56.838Z');
INSERT INTO "broadcasts" ("id","title","description","thumbnail_url","mode","provider","embed_url","playback_url","status","scheduled_at","ends_at","started_at","ended_at","recording_url","chat_enabled","viewer_count","created_by","created_at","updated_at") VALUES(2,'dfghjk','ss4dfi0o-fghjk','','direct','youtube','','','live','2026-11-11T20:59:00.000Z',NULL,'2026-11-11T20:59:56.838Z',NULL,'',1,0,3,'2026-11-11T20:57:59.708Z','2026-11-11T20:59:56.838Z');
INSERT INTO "broadcasts" ("id","title","description","thumbnail_url","mode","provider","embed_url","playback_url","status","scheduled_at","ends_at","started_at","ended_at","recording_url","chat_enabled","viewer_count","created_by","created_at","updated_at") VALUES(3,'s3edrtyuio','4vbunimo,','','external','youtube','https://www.youtube-nocookie.com/embed/pSLZ4_2lcJo','','live','2026-11-11T21:03:00.000Z',NULL,'2026-11-11T21:03:56.913Z',NULL,'',1,0,3,'2026-11-11T21:02:05.692Z','2026-11-11T21:03:56.913Z');
CREATE TABLE broadcast_events (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 broadcast_id INTEGER NOT NULL,
 event_type TEXT NOT NULL,
 details TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL,
 FOREIGN KEY(broadcast_id) REFERENCES broadcasts(id)
);
CREATE TABLE broadcast_chat_messages (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 broadcast_id INTEGER NOT NULL,
 display_name TEXT NOT NULL,
 message TEXT NOT NULL,
 created_at TEXT NOT NULL,
 moderated INTEGER NOT NULL DEFAULT 0,
 FOREIGN KEY(broadcast_id) REFERENCES broadcasts(id)
);
CREATE TABLE admin_login_attempts (
    address_key TEXT PRIMARY KEY,
    window_started_at INTEGER NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0
);
INSERT INTO "admin_login_attempts" ("address_key","window_started_at","attempts") VALUES('3MToTY5VESJxTgWS3zWn9UgrYzfrdqM3Ec0-PG36Bbw',1794290141,3);
INSERT INTO "admin_login_attempts" ("address_key","window_started_at","attempts") VALUES('4ckoxXGyupP-O6paIMWpt6TdAUT5u-Q7YnZOMgCg6Q4',1794335152,17);
INSERT INTO "admin_login_attempts" ("address_key","window_started_at","attempts") VALUES('NiBmZI1bM9yaIVzij7gi7mnKq0maYYS_x2OaMJOcizo',1794336005,13);
INSERT INTO "admin_login_attempts" ("address_key","window_started_at","attempts") VALUES('143t5_hJ_0vWsyFUgnx30XmCj1ohhiB9l0Xd9e4Zn80',1794340829,5);
INSERT INTO "admin_login_attempts" ("address_key","window_started_at","attempts") VALUES('iFcprXyiSToXyRAVv8-Pg37KEbZQ7r2yKdNnqvR6yEo',1794397089,3);
INSERT INTO "admin_login_attempts" ("address_key","window_started_at","attempts") VALUES('JI3gC7mGdvjZPPsQQyaNtmva1IRio77AgQn_iBI-0Hg',1794422069,1);
INSERT INTO "admin_login_attempts" ("address_key","window_started_at","attempts") VALUES('Uxo6YwGxTsf7KFYJiXm0ZEQa1K9dhiBrJn8vQ8lFuXg',1794424897,2);
CREATE TABLE admin_session_controls (
    admin_id INTEGER PRIMARY KEY,
    revoked_before REAL NOT NULL DEFAULT 0
);
INSERT INTO "admin_session_controls" ("admin_id","revoked_before") VALUES(3,1794428305);
INSERT INTO "admin_session_controls" ("admin_id","revoked_before") VALUES(4,1794431857.136);
INSERT INTO "admin_session_controls" ("admin_id","revoked_before") VALUES(5,1794184122.0899584);
CREATE TABLE ads (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL,
    target_url TEXT NOT NULL,
    placement TEXT NOT NULL DEFAULT 'home',
    active INTEGER NOT NULL DEFAULT 1,
    impressions INTEGER NOT NULL DEFAULT 0,
    clicks INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE TABLE donation_transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    provider TEXT NOT NULL,
    provider_payment_id TEXT NOT NULL UNIQUE,
    amount_minor INTEGER NOT NULL CHECK(amount_minor > 0),
    currency TEXT NOT NULL DEFAULT 'INR',
    donor_name TEXT NOT NULL DEFAULT '',
    display_name_public INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'pending',
    verified_at TEXT,
    created_at TEXT NOT NULL
);
CREATE TABLE homepage_image_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    image_url TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL,
    changed_by TEXT DEFAULT 'Super Admin'
);
INSERT INTO "homepage_image_history" ("id","image_url","created_at","changed_by") VALUES(3,'https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=Manrope:wght@400;500;600;700;800&family=Space+Grotesk:wght@400;500;600;700&display=swap''','2026-11-07T17:24:59.177805+00:00','admin');
INSERT INTO "homepage_image_history" ("id","image_url","created_at","changed_by") VALUES(11,'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcRv1c6r0j0vypWKKjwCFZi-P8LOFmXZDfnHl1bwnkkdDA&s=10','2026-11-08T12:15:23.377302+00:00','superadmin');
INSERT INTO "homepage_image_history" ("id","image_url","created_at","changed_by") VALUES(12,'https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=Manrope:wght@400;500;600;700;800&family=Space+Grotesk:wght@400;500;600;700&display=swap%27','2026-11-11T21:00:01.546Z','superadmin');
CREATE TABLE post_supports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    post_id INTEGER NOT NULL,
    supporter_hash TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(post_id, supporter_hash),
    FOREIGN KEY(post_id) REFERENCES posts(id) ON DELETE CASCADE
);
INSERT INTO "post_supports" ("id","post_id","supporter_hash","created_at") VALUES(1,1,'a0e7f3a9f9fdcb7e2ff8578717a40bee95c4b63e6d490fb643929367cfe5f1cf','2026-11-08T16:41:08.907879+00:00');
INSERT INTO "post_supports" ("id","post_id","supporter_hash","created_at") VALUES(2,1,'jqKvsiRxFWfkaGQ4K4iPGizQ9b8ZIcYzhlbYW1qIdwA','2026-11-10T12:22:17.550Z');
INSERT INTO "post_supports" ("id","post_id","supporter_hash","created_at") VALUES(3,1,'KNK977XmYrhQwPihi16J3H_uHH-o7lNhphNPNRQxqio','2026-11-11T19:25:41.568Z');
CREATE TABLE protected_security_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    admin_id INTEGER,
    username TEXT NOT NULL,
    event TEXT NOT NULL,
    details TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);
INSERT INTO "protected_security_events" ("id","admin_id","username","event","details","created_at") VALUES(1,1,'admin','audit_history_purged','Super Admin permanently deleted 118 activity log record(s).','2026-11-07T20:16:03.651422+00:00');
INSERT INTO "protected_security_events" ("id","admin_id","username","event","details","created_at") VALUES(2,3,'superadmin','login_history_purged','Super Admin deleted 12 login history records.','2026-11-08T14:58:30.674630+00:00');
INSERT INTO "protected_security_events" ("id","admin_id","username","event","details","created_at") VALUES(3,3,'superadmin','login_history_purged','Super Admin deleted 4 login history records.','2026-11-08T18:54:56.747584+00:00');
INSERT INTO "protected_security_events" ("id","admin_id","username","event","details","created_at") VALUES(4,3,'superadmin','audit_history_purged','Super Admin permanently deleted 280 activity log record(s).','2026-11-08T18:55:20.434275+00:00');
INSERT INTO "protected_security_events" ("id","admin_id","username","event","details","created_at") VALUES(5,3,'superadmin','login_history_purged','Super Admin deleted 22 login history records.','2026-11-09T00:29:30.675682+00:00');
CREATE TABLE admin_login_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    admin_id INTEGER,
    username TEXT NOT NULL,
    success INTEGER NOT NULL DEFAULT 0,
    country TEXT NOT NULL DEFAULT 'Unknown',
    city TEXT NOT NULL DEFAULT 'Unknown',
    browser TEXT NOT NULL DEFAULT 'Unknown',
    device TEXT NOT NULL DEFAULT 'Unknown',
    created_at TEXT NOT NULL
);
DELETE FROM sqlite_sequence;
INSERT INTO "sqlite_sequence" ("name","seq") VALUES('d1_migrations',6);
INSERT INTO "sqlite_sequence" ("name","seq") VALUES('admins',4);
INSERT INTO "sqlite_sequence" ("name","seq") VALUES('posts',5);
INSERT INTO "sqlite_sequence" ("name","seq") VALUES('issues',6);
INSERT INTO "sqlite_sequence" ("name","seq") VALUES('audit_logs',482);
INSERT INTO "sqlite_sequence" ("name","seq") VALUES('homepage_image_history',14);
INSERT INTO "sqlite_sequence" ("name","seq") VALUES('newsletter_delivery_logs',18);
INSERT INTO "sqlite_sequence" ("name","seq") VALUES('post_supports',3);
INSERT INTO "sqlite_sequence" ("name","seq") VALUES('protected_security_events',5);
INSERT INTO "sqlite_sequence" ("name","seq") VALUES('votes',8);
INSERT INTO "sqlite_sequence" ("name","seq") VALUES('admin_login_events',105);
INSERT INTO "sqlite_sequence" ("name","seq") VALUES('analytics_events',66);
INSERT INTO "sqlite_sequence" ("name","seq") VALUES('broadcasts',3);
INSERT INTO "sqlite_sequence" ("name","seq") VALUES('subscribers',1);
CREATE INDEX idx_analytics_created ON analytics_events(created_at);
CREATE INDEX idx_broadcast_status ON broadcasts(status, scheduled_at);
CREATE INDEX idx_ads_placement_active
ON ads(placement, active);
CREATE INDEX idx_donations_status
ON donation_transactions(status);
CREATE INDEX idx_security_events_created
ON protected_security_events(created_at);
CREATE INDEX idx_broadcasts_status_schedule
ON broadcasts(status, scheduled_at);
CREATE INDEX idx_donations_status_created
ON donation_transactions(status, created_at DESC);
CREATE INDEX idx_post_supports_post_created
ON post_supports(post_id, created_at DESC);
CREATE INDEX idx_admin_login_events_admin_created
ON admin_login_events(admin_id, created_at DESC);
