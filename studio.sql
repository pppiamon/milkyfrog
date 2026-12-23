BEGIN;
SET LOCAL standard_conforming_strings TO on;
SET LOCAL check_function_bodies TO off;
SET LOCAL lock_timeout TO '5s';

DO $check$
BEGIN
 IF to_regclass('studio.kesplus_module') IS NULL THEN
   RAISE EXCEPTION '请先在 KES Plus 应用中创建 studio 模块';
 END IF;
 IF EXISTS (SELECT 1 FROM pg_class WHERE relnamespace='studio'::regnamespace
    AND relname IN ('assets','tags','asset_tags','material_sources','templates','jobs','works',
                    'favorites','job_events','v_asset_usage','v_template_stats','v_work_details')) THEN
   RAISE EXCEPTION '当前模块已包含业务对象，请使用新建的 studio 模块';
 END IF;
END;
$check$;

CREATE OR REPLACE FUNCTION studio.set_favorite(p_data jsonb) RETURNS varchar
LANGUAGE plpgsql AS $fav$
DECLARE
 who varchar := NULLIF(kesplus_platform.user('userId'),'');
 selected_id varchar := nullif(btrim(p_data->>'target_id'),'');
 kind text := p_data->>'kind';
BEGIN
 IF who IS NULL THEN RAISE EXCEPTION '请先登录应用'; END IF;
 IF selected_id IS NULL OR (p_data->>'active') IS NULL OR (p_data->>'active') NOT IN ('true','false')
    OR kind IS NULL OR kind NOT IN ('asset','template') THEN RAISE EXCEPTION '请选择有效的素材或模板'; END IF;
 IF (p_data->>'active')::boolean THEN
   IF kind='asset' THEN
     INSERT INTO studio.favorites(owner_id,asset_id) VALUES(who,selected_id)
       ON CONFLICT(owner_id,asset_id) DO NOTHING;
   ELSE
     INSERT INTO studio.favorites(owner_id,template_id) VALUES(who,selected_id)
       ON CONFLICT(owner_id,template_id) DO NOTHING;
   END IF;
 ELSE
   DELETE FROM studio.favorites f WHERE f.owner_id=who AND
     ((kind='asset' AND f.asset_id=selected_id) OR (kind='template' AND f.template_id=selected_id));
 END IF;
 RETURN selected_id;
END;
$fav$;

CREATE OR REPLACE FUNCTION studio.complete_job(p_job_id text, p_output_path text DEFAULT NULL::text, p_note text DEFAULT NULL::text) RETURNS varchar
    LANGUAGE plpgsql
    AS $KES_$
DECLARE source_job studio.jobs%ROWTYPE; new_work_id VARCHAR(32); output_path TEXT;
BEGIN
 SELECT * INTO source_job FROM studio.jobs j WHERE j.id = p_job_id AND (j.owner_id=NULLIF(kesplus_platform.user('userId'),'') AND NOT j.is_example) FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION '任务不存在'; END IF;
 IF source_job.status <> 'pending' THEN RAISE EXCEPTION '任务已经结束，不能重复完成'; END IF;
 SELECT COALESCE(p_output_path, a.image_path) INTO output_path
 FROM studio.assets a WHERE a.id = source_job.asset_id;
 UPDATE studio.jobs SET status = 'succeeded', finished_at = clock_timestamp() WHERE id = p_job_id;
 INSERT INTO studio.works(title, job_id, parent_work_id, image_path)
 VALUES (source_job.title, source_job.id, source_job.parent_work_id, output_path)
 RETURNING id INTO new_work_id;
 IF p_note IS NOT NULL THEN
   UPDATE studio.job_events SET message = p_note WHERE job_id = p_job_id AND event_type = 'succeeded';
 END IF;
 RETURN new_work_id;
END;
$KES_$;

CREATE FUNCTION studio.create_job(p_title text, p_asset_id text, p_template_id text, p_parent_work_id text DEFAULT NULL::text, p_parameters jsonb DEFAULT NULL::jsonb) RETURNS varchar
    LANGUAGE plpgsql
    AS $KES_$
DECLARE new_job_id VARCHAR(32);
BEGIN
 INSERT INTO studio.jobs(title, asset_id, template_id, parent_work_id, parameters)
 VALUES (p_title, p_asset_id, p_template_id, p_parent_work_id, COALESCE(p_parameters, '{}'::jsonb))
 RETURNING id INTO new_job_id;
 RETURN new_job_id;
END;
$KES_$;

CREATE OR REPLACE FUNCTION studio.fail_job(p_job_id text, p_message text DEFAULT NULL::text) RETURNS varchar
    LANGUAGE plpgsql
    AS $KES_$
DECLARE current_status TEXT;
BEGIN
 SELECT j.status INTO current_status FROM studio.jobs j WHERE j.id = p_job_id AND (j.owner_id=NULLIF(kesplus_platform.user('userId'),'') AND NOT j.is_example) FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION '任务不存在'; END IF;
 IF current_status <> 'pending' THEN RAISE EXCEPTION '任务已经结束，不能重复失败'; END IF;
 UPDATE studio.jobs SET status = 'failed', finished_at = clock_timestamp() WHERE id = p_job_id;
 UPDATE studio.job_events SET message = COALESCE(p_message, '转换失败')
 WHERE job_id = p_job_id AND event_type = 'failed';
 RETURN p_job_id::varchar(32);
END;
$KES_$;

CREATE FUNCTION studio.new_id() RETURNS varchar
    LANGUAGE sql
    AS $KES_$
 SELECT md5(random()::text || clock_timestamp()::text)::varchar(32);
$KES_$;

SET LOCAL default_tablespace = '';

SET LOCAL default_table_access_method = heap;

SET LOCAL escape = off;
CREATE TABLE studio.assets (
    id character varying(32 char) DEFAULT studio.new_id() NOT NULL,
    name character varying(120 char) NOT NULL,
    description text,
    image_path text NOT NULL,
    expression character varying(40 char) NOT NULL,
    view_angle character varying(40 char) NOT NULL,
    scene character varying(60 char) NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    source_id character varying(32 char),
    source_page_url text
);

CREATE FUNCTION studio.filter_assets(p_tag_ids jsonb DEFAULT '[]'::jsonb) RETURNS SETOF studio.assets
    LANGUAGE sql STABLE
    AS $KES_$
 WITH requested AS (SELECT value AS id FROM jsonb_array_elements_text(COALESCE(p_tag_ids, '[]'::jsonb))),
 selected AS (SELECT t.id, t.category FROM studio.tags t JOIN requested r ON r.id = t.id)
 SELECT a.* FROM studio.assets a
 WHERE NOT EXISTS (SELECT 1 FROM requested r WHERE NOT EXISTS (SELECT 1 FROM studio.tags t WHERE t.id = r.id))
 AND NOT EXISTS (
   SELECT DISTINCT s.category FROM selected s WHERE NOT EXISTS (
     SELECT 1 FROM studio.asset_tags atg JOIN selected wanted ON wanted.id = atg.tag_id
     WHERE atg.asset_id = a.id AND wanted.category = s.category
   )
 ) ORDER BY a.created_at DESC, a.id;
$KES_$;

CREATE OR REPLACE FUNCTION studio.get_work_lineage(p_work_id text) RETURNS TABLE(id varchar, title varchar, job_id varchar, parent_work_id varchar, image_path text, created_at timestamp with time zone, depth integer)
    LANGUAGE sql STABLE
    AS $KES_$
 WITH RECURSIVE lineage AS (
   SELECT w.id, w.title, w.job_id, w.parent_work_id, w.image_path, w.created_at, 0 AS depth
   FROM studio.v_work_details w WHERE w.id = p_work_id
   UNION ALL
   SELECT p.id, p.title, p.job_id, p.parent_work_id, p.image_path, p.created_at, c.depth + 1
   FROM studio.v_work_details p JOIN lineage c ON p.id = c.parent_work_id
 ) SELECT l.id, l.title, l.job_id, l.parent_work_id, l.image_path, l.created_at, l.depth
 FROM lineage l ORDER BY l.depth DESC;
$KES_$;

CREATE OR REPLACE FUNCTION studio.guard_job() RETURNS trigger
    LANGUAGE plpgsql
    AS $KES_$
DECLARE template_parameters JSONB;
BEGIN
 IF TG_OP = 'INSERT' THEN
   NEW.owner_id := NULLIF(kesplus_platform.user('userId'),'');
   NEW.is_example := false;
   IF NEW.owner_id IS NULL THEN RAISE EXCEPTION '请先登录后再保存创作'; END IF;
   IF NEW.status <> 'pending' THEN
     RAISE EXCEPTION '新任务必须从 pending 状态开始';
   END IF;
   IF NEW.parent_work_id IS NOT NULL THEN
     PERFORM 1 FROM studio.works w JOIN studio.jobs parent_job ON parent_job.id=w.job_id
       WHERE w.id=NEW.parent_work_id AND (parent_job.is_example OR parent_job.owner_id=NULLIF(kesplus_platform.user('userId'),'')) FOR KEY SHARE OF w;
     IF NOT FOUND THEN
       RAISE foreign_key_violation USING MESSAGE = '任务的父作品不存在';
     END IF;
   END IF;
   SELECT t.parameters INTO template_parameters FROM studio.templates t WHERE t.id = NEW.template_id;
   IF FOUND THEN
     NEW.parameters := template_parameters || COALESCE(NEW.parameters, '{}'::jsonb);
   END IF;
   NEW.started_at := COALESCE(NEW.started_at, NEW.created_at);
 ELSE
   IF NEW.owner_id IS DISTINCT FROM OLD.owner_id OR NEW.is_example IS DISTINCT FROM OLD.is_example
      OR OLD.is_example OR OLD.owner_id IS DISTINCT FROM NULLIF(kesplus_platform.user('userId'),'') THEN
      RAISE EXCEPTION '仅可处理自己的任务';
   END IF;
   IF NEW.asset_id IS DISTINCT FROM OLD.asset_id
      OR NEW.template_id IS DISTINCT FROM OLD.template_id
      OR NEW.parent_work_id IS DISTINCT FROM OLD.parent_work_id
      OR NEW.parameters IS DISTINCT FROM OLD.parameters THEN
     RAISE EXCEPTION '任务的素材、模板、父作品和参数快照不可修改';
   END IF;
   IF NEW.status IS DISTINCT FROM OLD.status
      AND NOT (OLD.status = 'pending' AND NEW.status IN ('succeeded', 'failed')) THEN
     RAISE EXCEPTION '任务已经结束，不能再次转换状态';
   END IF;
 END IF;
 RETURN NEW;
END;
$KES_$;

CREATE FUNCTION studio.guard_template_version() RETURNS trigger
    LANGUAGE plpgsql
    AS $KES_$
BEGIN
 IF (NEW.name IS DISTINCT FROM OLD.name OR NEW.version IS DISTINCT FROM OLD.version
     OR NEW.style IS DISTINCT FROM OLD.style OR NEW.parameters IS DISTINCT FROM OLD.parameters)
    AND EXISTS (SELECT 1 FROM studio.jobs j WHERE j.template_id = OLD.id) THEN
   RAISE EXCEPTION '该模板版本已被使用，请新建版本';
 END IF;
 RETURN NEW;
END;
$KES_$;

CREATE FUNCTION studio.guard_work() RETURNS trigger
    LANGUAGE plpgsql
    AS $KES_$
DECLARE source_job studio.jobs%ROWTYPE;
BEGIN
 IF TG_OP = 'DELETE' THEN
   IF EXISTS (SELECT 1 FROM studio.jobs j WHERE j.parent_work_id = OLD.id) THEN
     RAISE foreign_key_violation USING MESSAGE = '作品已被后续任务引用，不能删除';
   END IF;
   RETURN OLD;
 END IF;
 IF TG_OP = 'UPDATE' AND (NEW.job_id IS DISTINCT FROM OLD.job_id
      OR NEW.parent_work_id IS DISTINCT FROM OLD.parent_work_id) THEN
   RAISE EXCEPTION '作品的来源任务和父版本不可修改';
 END IF;
 SELECT * INTO source_job FROM studio.jobs j WHERE j.id = NEW.job_id;
 IF NOT FOUND THEN
   RAISE foreign_key_violation USING MESSAGE = '作品的来源任务不存在';
 END IF;
 IF source_job.status <> 'succeeded' THEN
   RAISE EXCEPTION '作品只能由成功任务生成';
 END IF;
 IF NEW.parent_work_id IS DISTINCT FROM source_job.parent_work_id THEN
   RAISE EXCEPTION '作品父版本必须与任务来源一致';
 END IF;
 RETURN NEW;
END;
$KES_$;

CREATE FUNCTION studio.record_job_event() RETURNS trigger
    LANGUAGE plpgsql
    AS $KES_$
BEGIN
 IF TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status THEN
   INSERT INTO studio.job_events(job_id, event_type, message, created_at)
   VALUES (NEW.id, NEW.status,
     CASE NEW.status WHEN 'pending' THEN '任务已建立，模板参数已保存'
       WHEN 'succeeded' THEN '转换完成，作品已生成' ELSE '转换失败' END,
     COALESCE(NEW.finished_at, NEW.created_at));
 END IF;
 RETURN NEW;
END;
$KES_$;

CREATE FUNCTION studio.save_asset(p_data jsonb) RETURNS varchar
    LANGUAGE plpgsql
    AS $KES_$
DECLARE asset_id_value VARCHAR(32); tag_id_value VARCHAR(32); category_value TEXT; name_value TEXT;
BEGIN
 asset_id_value := COALESCE(NULLIF(p_data->>'id', ''), studio.new_id());
 INSERT INTO studio.assets(id, name, description, image_path, expression, view_angle, scene, source_id, source_page_url)
 VALUES (asset_id_value, p_data->>'name', p_data->>'description', p_data->>'image_path',
   p_data->>'expression', p_data->>'view_angle', p_data->>'scene',
   NULLIF(p_data->>'source_id', ''), NULLIF(p_data->>'source_page_url', ''))
 ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description,
   image_path = EXCLUDED.image_path, expression = EXCLUDED.expression,
   view_angle = EXCLUDED.view_angle, scene = EXCLUDED.scene,
   source_id = CASE WHEN p_data ? 'source_id' THEN EXCLUDED.source_id ELSE studio.assets.source_id END,
   source_page_url = CASE WHEN p_data ? 'source_page_url' THEN EXCLUDED.source_page_url ELSE studio.assets.source_page_url END;
 DELETE FROM studio.asset_tags atg USING studio.tags t
 WHERE atg.tag_id = t.id AND atg.asset_id = asset_id_value AND t.category IN ('expression', 'view', 'scene');
 FOR category_value, name_value IN
   SELECT v.category, v.name FROM (VALUES
     ('expression', p_data->>'expression'), ('view', p_data->>'view_angle'), ('scene', p_data->>'scene')
   ) AS v(category, name)
 LOOP
   INSERT INTO studio.tags(name, category) VALUES (name_value, category_value)
   ON CONFLICT (category, name) DO UPDATE SET name = EXCLUDED.name
   RETURNING id INTO tag_id_value;
   INSERT INTO studio.asset_tags(asset_id, tag_id) VALUES (asset_id_value, tag_id_value)
   ON CONFLICT (asset_id, tag_id) DO NOTHING;
 END LOOP;
 RETURN asset_id_value;
END;
$KES_$;

CREATE FUNCTION studio.save_template(p_data jsonb) RETURNS varchar
    LANGUAGE plpgsql
    AS $KES_$
DECLARE template_id_value VARCHAR(32); template_parameters JSONB;
BEGIN
 template_id_value := COALESCE(NULLIF(p_data->>'id', ''), studio.new_id());
 template_parameters := CASE WHEN jsonb_typeof(p_data->'parameters') = 'string'
   THEN (p_data->>'parameters')::jsonb ELSE COALESCE(p_data->'parameters', '{}'::jsonb) END;
 INSERT INTO studio.templates(id, name, version, style, parameters)
 VALUES (template_id_value, p_data->>'name', (p_data->>'version')::integer, p_data->>'style', template_parameters)
 ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, version = EXCLUDED.version,
   style = EXCLUDED.style, parameters = EXCLUDED.parameters;
 RETURN template_id_value;
END;
$KES_$;

SET LOCAL escape = off;
CREATE TABLE studio.asset_tags (
    asset_id character varying(32 char) NOT NULL,
    tag_id character varying(32 char) NOT NULL
);

SET LOCAL escape = off;
CREATE TABLE studio.job_events (
    id character varying(32 char) DEFAULT studio.new_id() NOT NULL,
    job_id character varying(32 char) NOT NULL,
    event_type character varying(20 char) NOT NULL,
    message text,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT job_events_event_type_check CHECK (((event_type)::text = ANY ((ARRAY['pending'::varchar, 'succeeded'::varchar, 'failed'::varchar])::text[])))
);

SET LOCAL escape = off;
CREATE TABLE studio.jobs (
    owner_id varchar(64),
    is_example boolean NOT NULL DEFAULT false,
    CONSTRAINT ck_job_owner CHECK (is_example = (owner_id IS NULL)),
    id character varying(32 char) DEFAULT studio.new_id() NOT NULL,
    title character varying(160 char) NOT NULL,
    asset_id character varying(32 char) NOT NULL,
    template_id character varying(32 char) NOT NULL,
    status character varying(20 char) DEFAULT 'pending'::varchar NOT NULL,
    parent_work_id character varying(32 char),
    parameters jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    started_at timestamp with time zone,
    finished_at timestamp with time zone,
    CONSTRAINT ck_job_parameters CHECK ((jsonb_typeof(parameters) = 'object'::text)),
    CONSTRAINT ck_job_status CHECK (((status)::text = ANY ((ARRAY['pending'::varchar, 'succeeded'::varchar, 'failed'::varchar])::text[]))),
    CONSTRAINT ck_job_terminal_time CHECK (((((status)::text = 'pending'::text) AND (finished_at IS NULL)) OR (((status)::text = ANY ((ARRAY['succeeded'::varchar, 'failed'::varchar])::text[])) AND (finished_at IS NOT NULL)))),
    CONSTRAINT ck_job_times CHECK ((((started_at IS NULL) OR (started_at >= created_at)) AND ((finished_at IS NULL) OR (finished_at >= COALESCE(started_at, created_at)))))
);

SET LOCAL escape = off;
CREATE TABLE studio.material_sources (
    id character varying(32 char) NOT NULL,
    name text NOT NULL,
    entry_url text NOT NULL,
    sort_order integer NOT NULL
);

SET LOCAL escape = off;
CREATE TABLE studio.tags (
    id character varying(32 char) DEFAULT studio.new_id() NOT NULL,
    name character varying(40 char) NOT NULL,
    category character varying(20 char) NOT NULL,
    CONSTRAINT tags_category_check CHECK (((category)::text = ANY ((ARRAY['expression'::varchar, 'action'::varchar, 'view'::varchar, 'scene'::varchar])::text[])))
);

SET LOCAL escape = off;
CREATE TABLE studio.templates (
    id character varying(32 char) DEFAULT studio.new_id() NOT NULL,
    name character varying(120 char) NOT NULL,
    version integer NOT NULL,
    style character varying(60 char) NOT NULL,
    parameters jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT ck_template_parameters CHECK ((jsonb_typeof(parameters) = 'object'::text)),
    CONSTRAINT templates_version_check CHECK ((version > 0))
);

SET LOCAL escape = off;
CREATE TABLE studio.works (
    id character varying(32 char) DEFAULT studio.new_id() NOT NULL,
    title character varying(160 char) NOT NULL,
    job_id character varying(32 char) NOT NULL,
    parent_work_id character varying(32 char),
    image_path text NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT ck_work_parent CHECK (((parent_work_id IS NULL) OR ((parent_work_id)::text <> (id)::text)))
);

ALTER TABLE ONLY studio.asset_tags
    ADD CONSTRAINT asset_tags_pkey PRIMARY KEY (asset_id, tag_id);

ALTER TABLE ONLY studio.assets
    ADD CONSTRAINT assets_pkey PRIMARY KEY (id);

ALTER TABLE ONLY studio.job_events
    ADD CONSTRAINT job_events_pkey PRIMARY KEY (id);

ALTER TABLE ONLY studio.jobs
    ADD CONSTRAINT jobs_pkey PRIMARY KEY (id);

ALTER TABLE ONLY studio.material_sources
    ADD CONSTRAINT material_sources_entry_url_key UNIQUE (entry_url);

ALTER TABLE ONLY studio.material_sources
    ADD CONSTRAINT material_sources_pkey PRIMARY KEY (id);

ALTER TABLE ONLY studio.tags
    ADD CONSTRAINT tags_pkey PRIMARY KEY (id);

ALTER TABLE ONLY studio.templates
    ADD CONSTRAINT templates_pkey PRIMARY KEY (id);

ALTER TABLE ONLY studio.job_events
    ADD CONSTRAINT uq_job_event UNIQUE (job_id, event_type);

ALTER TABLE ONLY studio.tags
    ADD CONSTRAINT uq_tag_category_name UNIQUE (category, name);

ALTER TABLE ONLY studio.templates
    ADD CONSTRAINT uq_template_version UNIQUE (name, version);

ALTER TABLE ONLY studio.works
    ADD CONSTRAINT works_job_id_key UNIQUE (job_id);

ALTER TABLE ONLY studio.works
    ADD CONSTRAINT works_pkey PRIMARY KEY (id);

CREATE INDEX ix_asset_tags_tag ON studio.asset_tags USING btree (tag_id, asset_id);

CREATE INDEX ix_assets_source ON studio.assets USING btree (source_id);

CREATE INDEX ix_events_job_time ON studio.job_events USING btree (job_id, created_at);

CREATE INDEX ix_jobs_asset ON studio.jobs USING btree (asset_id);

CREATE INDEX ix_jobs_parent ON studio.jobs USING btree (parent_work_id);

CREATE INDEX ix_jobs_status_created ON studio.jobs USING btree (status, created_at);

CREATE INDEX ix_jobs_template_status ON studio.jobs USING btree (template_id, status);

CREATE INDEX ix_works_parent ON studio.works USING btree (parent_work_id);

CREATE OR REPLACE TRIGGER trg_guard_job BEFORE INSERT OR UPDATE ON studio.jobs FOR EACH ROW EXECUTE FUNCTION studio.guard_job();

CREATE OR REPLACE TRIGGER trg_guard_template_version BEFORE UPDATE ON studio.templates FOR EACH ROW EXECUTE FUNCTION studio.guard_template_version();

CREATE OR REPLACE TRIGGER trg_guard_work BEFORE INSERT OR DELETE OR UPDATE ON studio.works FOR EACH ROW EXECUTE FUNCTION studio.guard_work();

CREATE OR REPLACE TRIGGER trg_record_job_event AFTER INSERT OR UPDATE ON studio.jobs FOR EACH ROW EXECUTE FUNCTION studio.record_job_event();

ALTER TABLE ONLY studio.asset_tags
    ADD CONSTRAINT asset_tags_asset_id_fkey FOREIGN KEY (asset_id) REFERENCES studio.assets(id) ON DELETE CASCADE;

ALTER TABLE ONLY studio.asset_tags
    ADD CONSTRAINT asset_tags_tag_id_fkey FOREIGN KEY (tag_id) REFERENCES studio.tags(id) ON DELETE CASCADE;

ALTER TABLE ONLY studio.assets
    ADD CONSTRAINT assets_source_id_fkey FOREIGN KEY (source_id) REFERENCES studio.material_sources(id);

ALTER TABLE ONLY studio.job_events
    ADD CONSTRAINT job_events_job_id_fkey FOREIGN KEY (job_id) REFERENCES studio.jobs(id);

ALTER TABLE ONLY studio.jobs
    ADD CONSTRAINT jobs_asset_id_fkey FOREIGN KEY (asset_id) REFERENCES studio.assets(id);

ALTER TABLE ONLY studio.jobs
    ADD CONSTRAINT jobs_template_id_fkey FOREIGN KEY (template_id) REFERENCES studio.templates(id);

ALTER TABLE ONLY studio.works
    ADD CONSTRAINT works_job_id_fkey FOREIGN KEY (job_id) REFERENCES studio.jobs(id);

ALTER TABLE ONLY studio.works
    ADD CONSTRAINT works_parent_work_id_fkey FOREIGN KEY (parent_work_id) REFERENCES studio.works(id);

CREATE TABLE studio.favorites (
 id varchar(32) PRIMARY KEY DEFAULT studio.new_id(),
 owner_id varchar(64) NOT NULL REFERENCES kesplus_base.kesplus_user(id) ON DELETE CASCADE,
 asset_id varchar(32) REFERENCES studio.assets(id) ON DELETE CASCADE,
 template_id varchar(32) REFERENCES studio.templates(id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT current_timestamp,
 CONSTRAINT ck_favorite_kind CHECK ((asset_id IS NULL) <> (template_id IS NULL)),
 CONSTRAINT uq_fav_asset UNIQUE(owner_id,asset_id),
 CONSTRAINT uq_fav_template UNIQUE(owner_id,template_id)
);

CREATE INDEX ix_favorite_assets ON studio.favorites(asset_id);
CREATE INDEX ix_favorite_templates ON studio.favorites(template_id);
CREATE INDEX ix_jobs_owner_time ON studio.jobs(owner_id,created_at DESC);

CREATE VIEW studio.v_asset_usage AS
 SELECT a.id,a.name,a.image_path,a.expression,a.view_angle,a.scene,
  coalesce(j.total_jobs,0) AS total_jobs,coalesce(j.succeeded_jobs,0) AS succeeded_jobs,
  coalesce(f.n,0) AS favorite_count,coalesce(j.total_jobs,0) AS use_count,
  coalesce(j.reuse_count,0) AS reuse_count
 FROM studio.assets a
 LEFT JOIN (SELECT asset_id,count(*) AS total_jobs,count(*) FILTER (WHERE status='succeeded') AS succeeded_jobs,
      count(*)-count(DISTINCT owner_id) AS reuse_count
      FROM studio.jobs WHERE NOT is_example GROUP BY asset_id) j ON j.asset_id=a.id
 LEFT JOIN (SELECT asset_id,count(*) AS n FROM studio.favorites WHERE asset_id IS NOT NULL GROUP BY asset_id) f ON f.asset_id=a.id;

CREATE VIEW studio.v_template_stats AS
 SELECT t.id,t.name,t.version,t.style,t.parameters,
  COALESCE(j.total_jobs,0) AS total_jobs,COALESCE(j.pending_jobs,0) AS pending_jobs,
  COALESCE(j.succeeded_jobs,0) AS succeeded_jobs,COALESCE(j.failed_jobs,0) AS failed_jobs,
  round(100.0*j.succeeded_jobs/NULLIF(j.succeeded_jobs+j.failed_jobs,0),2) AS success_rate,
  j.avg_seconds,COALESCE(f.n,0) AS favorite_count,COALESCE(j.total_jobs,0) AS use_count,
  COALESCE(j.reuse_count,0) AS reuse_count
 FROM studio.templates t
 LEFT JOIN (
  SELECT template_id,count(*) AS total_jobs,
   count(*) FILTER (WHERE status='pending') AS pending_jobs,
   count(*) FILTER (WHERE status='succeeded') AS succeeded_jobs,
   count(*) FILTER (WHERE status='failed') AS failed_jobs,
   count(*)-count(DISTINCT owner_id) AS reuse_count,
   round(avg(EXTRACT(EPOCH FROM finished_at-started_at))::numeric,3) AS avg_seconds
  FROM studio.jobs WHERE NOT is_example GROUP BY template_id
 ) j ON j.template_id=t.id
 LEFT JOIN (SELECT template_id,count(*) AS n FROM studio.favorites WHERE template_id IS NOT NULL GROUP BY template_id) f ON f.template_id=t.id;

CREATE VIEW studio.v_work_details AS
 SELECT w.id,w.title,w.job_id,w.parent_work_id,w.image_path,w.created_at,j.asset_id,a.name AS asset_name,
 j.template_id,t.name AS template_name,t.version AS template_version,t.style,j.parameters,j.status,j.is_example
 FROM studio.works w JOIN studio.jobs j ON j.id=w.job_id
 JOIN studio.assets a ON a.id=j.asset_id JOIN studio.templates t ON t.id=j.template_id
 WHERE (j.is_example OR j.owner_id=NULLIF(kesplus_platform.user('userId'),''));

CREATE INDEX IF NOT EXISTS ix_assets_created_id ON studio.assets(created_at DESC, id);
CREATE INDEX IF NOT EXISTS ix_jobs_created_id ON studio.jobs(created_at DESC, id);

CREATE OR REPLACE FUNCTION studio.check_course_input() RETURNS trigger
LANGUAGE plpgsql AS $mf$
BEGIN
  IF TG_TABLE_NAME = 'assets' THEN
    IF NULLIF(btrim(NEW.name), '') IS NULL OR NULLIF(btrim(NEW.image_path), '') IS NULL THEN
      RAISE EXCEPTION '素材名称和图片地址不能为空';
    END IF;
    IF NULLIF(btrim(NEW.expression), '') IS NULL OR NULLIF(btrim(NEW.view_angle), '') IS NULL
       OR NULLIF(btrim(NEW.scene), '') IS NULL THEN
      RAISE EXCEPTION '请填写表情、视角和场景';
    END IF;
    IF char_length(NEW.scene) > 40 THEN
      RAISE EXCEPTION '场景名称不能超过 40 个字符';
    END IF;
  ELSIF TG_TABLE_NAME = 'templates' THEN
    IF NULLIF(btrim(NEW.name), '') IS NULL THEN RAISE EXCEPTION '模板名称不能为空'; END IF;
    IF NEW.version IS NULL OR NEW.version < 1 THEN RAISE EXCEPTION '模板版本须为正整数'; END IF;
    IF jsonb_typeof(NEW.parameters) IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION '模板参数须为 JSON 对象';
    END IF;
  ELSIF TG_TABLE_NAME = 'jobs' THEN
    IF NULLIF(btrim(NEW.title), '') IS NULL THEN RAISE EXCEPTION '任务名称不能为空'; END IF;
    IF NULLIF(btrim(NEW.asset_id), '') IS NULL OR NULLIF(btrim(NEW.template_id), '') IS NULL THEN
      RAISE EXCEPTION '请选择素材和模板版本';
    END IF;
  END IF;
  RETURN NEW;
END;
$mf$;

CREATE OR REPLACE TRIGGER trg_validate_asset BEFORE INSERT OR UPDATE ON studio.assets
FOR EACH ROW EXECUTE FUNCTION studio.check_course_input();
CREATE OR REPLACE TRIGGER trg_validate_template BEFORE INSERT OR UPDATE ON studio.templates
FOR EACH ROW EXECUTE FUNCTION studio.check_course_input();
CREATE OR REPLACE TRIGGER trg_validate_job BEFORE INSERT ON studio.jobs
FOR EACH ROW EXECUTE FUNCTION studio.check_course_input();

CREATE OR REPLACE PROCEDURE studio.delete_asset(IN p_asset_id text)
LANGUAGE plpgsql AS $mf$
BEGIN
  IF NULLIF(btrim(p_asset_id), '') IS NULL THEN RAISE EXCEPTION '请选择需要删除的素材'; END IF;
  PERFORM 1 FROM studio.assets a WHERE a.id = p_asset_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION '素材不存在或已经删除'; END IF;
  IF EXISTS (SELECT 1 FROM studio.jobs j WHERE j.asset_id = p_asset_id) THEN
    RAISE EXCEPTION '已有创作任务引用该素材，不能删除';
  END IF;
  DELETE FROM studio.assets a WHERE a.id = p_asset_id;
END;
$mf$;

CREATE OR REPLACE FUNCTION studio.remove_asset(p_data jsonb) RETURNS text
LANGUAGE plpgsql AS $mf$
DECLARE
  v_id text := p_data->>'id';
BEGIN
  CALL studio.delete_asset(v_id);
  RETURN v_id;
END;
$mf$;

CREATE OR REPLACE FUNCTION studio.search_dates(p_data jsonb)
RETURNS TABLE(lower_bound timestamp with time zone, upper_bound timestamp with time zone)
LANGUAGE plpgsql STABLE AS $mf$
DECLARE
  v_start text := NULLIF(btrim(p_data->>'date_from'), '');
  v_end text := NULLIF(btrim(p_data->>'date_to'), '');
BEGIN
  IF v_start !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR v_end !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN
    RAISE EXCEPTION '日期格式应为 YYYY-MM-DD';
  END IF;
  IF v_start > v_end THEN RAISE EXCEPTION '起始日期不能晚于结束日期'; END IF;
  lower_bound := (v_start::timestamp AT TIME ZONE 'Asia/Shanghai');
  upper_bound := ((v_end::timestamp + interval '1 day') AT TIME ZONE 'Asia/Shanghai');
  RETURN NEXT;
EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow THEN
  RAISE EXCEPTION '请填写有效的日期';
END;
$mf$;

CREATE OR REPLACE FUNCTION studio.search_assets(p_data jsonb)
RETURNS SETOF studio.assets LANGUAGE plpgsql STABLE AS $mf$
DECLARE
  v_kw text := NULLIF(btrim(p_data->>'keyword'), '');
  v_tags jsonb := COALESCE(NULLIF(btrim(p_data->>'tag_ids'), '')::jsonb, '[]'::jsonb);
  v_tag text := NULLIF(btrim(p_data->>'tag_id'), '');
  v_from timestamp with time zone;
  v_until timestamp with time zone;
BEGIN
  SELECT d.lower_bound,d.upper_bound INTO v_from,v_until FROM studio.search_dates(p_data) d;
  IF jsonb_typeof(v_tags) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION '请选择有效标签'; END IF;
  IF v_tag IS NOT NULL THEN v_tags := v_tags || jsonb_build_array(v_tag); END IF;
  RETURN QUERY
  SELECT a.* FROM studio.assets a
  WHERE (v_kw IS NULL OR strpos(lower(a.name || ' ' || COALESCE(a.description, '')), lower(v_kw)) > 0)
    AND (v_from IS NULL OR a.created_at >= v_from)
    AND (v_until IS NULL OR a.created_at < v_until)
    AND (jsonb_array_length(v_tags) = 0 OR a.id IN (SELECT f.id FROM studio.filter_assets(v_tags) f))
  ORDER BY a.created_at DESC,a.id;
END;
$mf$;

CREATE OR REPLACE FUNCTION studio.search_jobs(p_data jsonb)
RETURNS TABLE(
  id varchar, title varchar, asset_id varchar, template_id varchar, status varchar,
  parent_work_id varchar, parameters jsonb, created_at timestamp with time zone,
  started_at timestamp with time zone, finished_at timestamp with time zone,
  asset_name varchar, template_name varchar, template_version integer
) LANGUAGE plpgsql STABLE AS $mf$
DECLARE
  v_kw text := NULLIF(btrim(p_data->>'keyword'), '');
  v_status text := NULLIF(btrim(p_data->>'status'), '');
  v_template text := NULLIF(btrim(p_data->>'template_id'), '');
  v_from timestamp with time zone;
  v_until timestamp with time zone;
BEGIN
  SELECT d.lower_bound,d.upper_bound INTO v_from,v_until FROM studio.search_dates(p_data) d;
  IF v_status NOT IN ('pending','succeeded','failed') THEN RAISE EXCEPTION '任务状态不正确'; END IF;
  RETURN QUERY
  SELECT j.id,j.title,j.asset_id,j.template_id,j.status,j.parent_work_id,j.parameters,
         j.created_at,j.started_at,j.finished_at,a.name,t.name,t.version
  FROM studio.jobs j
  JOIN studio.assets a ON a.id = j.asset_id
  JOIN studio.templates t ON t.id = j.template_id
  WHERE (j.is_example OR j.owner_id=NULLIF(kesplus_platform.user('userId'),'')) AND (v_kw IS NULL OR strpos(lower(j.title || ' ' || a.name || ' ' || t.name), lower(v_kw)) > 0)
    AND (v_status IS NULL OR j.status = v_status)
    AND (v_template IS NULL OR j.template_id = v_template)
    AND (v_from IS NULL OR j.created_at >= v_from)
    AND (v_until IS NULL OR j.created_at < v_until)
  ORDER BY j.created_at DESC,j.id;
END;
$mf$;

CREATE OR REPLACE PROCEDURE studio.correct_biz_data_after_import(params JSONB)
AS $$
BEGIN
 IF EXISTS (
   SELECT 1 FROM studio.jobs j LEFT JOIN studio.works w ON w.id = j.parent_work_id
   WHERE j.parent_work_id IS NOT NULL AND w.id IS NULL
 ) THEN RAISE EXCEPTION '导入任务的父作品不存在'; END IF;
 IF EXISTS (
   SELECT 1 FROM studio.works w JOIN studio.jobs j ON j.id = w.job_id
   WHERE j.status <> 'succeeded' OR w.parent_work_id IS DISTINCT FROM j.parent_work_id
 ) THEN RAISE EXCEPTION '导入作品与任务来源不一致'; END IF;
 IF EXISTS (
   SELECT 1 FROM studio.jobs j LEFT JOIN studio.works w ON w.job_id = j.id
   WHERE (j.status = 'succeeded' AND w.id IS NULL)
      OR (j.status <> 'succeeded' AND w.id IS NOT NULL)
 ) THEN RAISE EXCEPTION '导入任务状态与作品结果不一致'; END IF;

 EXECUTE 'DROP TRIGGER IF EXISTS trg_guard_job ON studio.jobs';
 EXECUTE 'CREATE TRIGGER trg_guard_job BEFORE INSERT OR UPDATE ON studio.jobs
   FOR EACH ROW EXECUTE PROCEDURE studio.guard_job()';
 EXECUTE 'DROP TRIGGER IF EXISTS trg_record_job_event ON studio.jobs';
 EXECUTE 'CREATE TRIGGER trg_record_job_event AFTER INSERT OR UPDATE ON studio.jobs
   FOR EACH ROW EXECUTE PROCEDURE studio.record_job_event()';
 EXECUTE 'DROP TRIGGER IF EXISTS trg_guard_work ON studio.works';
 EXECUTE 'CREATE TRIGGER trg_guard_work BEFORE INSERT OR UPDATE OR DELETE ON studio.works
   FOR EACH ROW EXECUTE PROCEDURE studio.guard_work()';
 EXECUTE 'DROP TRIGGER IF EXISTS trg_guard_template_version ON studio.templates';
 EXECUTE 'CREATE TRIGGER trg_guard_template_version BEFORE UPDATE ON studio.templates
   FOR EACH ROW EXECUTE PROCEDURE studio.guard_template_version()';
 EXECUTE 'DROP TRIGGER IF EXISTS trg_validate_asset ON studio.assets';
 EXECUTE 'CREATE TRIGGER trg_validate_asset BEFORE INSERT OR UPDATE ON studio.assets
FOR EACH ROW EXECUTE PROCEDURE studio.check_course_input()';
 EXECUTE 'DROP TRIGGER IF EXISTS trg_validate_template ON studio.templates';
 EXECUTE 'CREATE TRIGGER trg_validate_template BEFORE INSERT OR UPDATE ON studio.templates
FOR EACH ROW EXECUTE PROCEDURE studio.check_course_input()';
 EXECUTE 'DROP TRIGGER IF EXISTS trg_validate_job ON studio.jobs';
 EXECUTE 'CREATE TRIGGER trg_validate_job BEFORE INSERT ON studio.jobs
FOR EACH ROW EXECUTE PROCEDURE studio.check_course_input()';
END;
$$ LANGUAGE plpgsql;

COMMIT;
