BEGIN;
SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY;
DO $check$
DECLARE
  who varchar := NULLIF(kesplus_platform.user('userId'),'');
  expected_jobs bigint;
  expected_works bigint;
BEGIN
  IF (SELECT count(*) FROM studio.kesplus_module_role) <> 2
    OR (SELECT count(*) FROM studio.kesplus_module_role
        WHERE (code='creator' AND name='二次创作者') OR (code='maintainer' AND name='素材维护者')) <> 2
    OR EXISTS (
      SELECT 1
      FROM studio.kesplus_module_role r
      JOIN studio.kesplus_module_role_permission rp ON rp.role_id=r.id
      JOIN studio.kesplus_module_permission p ON p.id=rp.permission_id
      WHERE p.code LIKE 'studio:%' AND p.code NOT IN (
        'studio:use', CASE WHEN r.code='creator' THEN 'studio:create' ELSE 'studio:maintain' END
      )
    ) OR (
      SELECT count(DISTINCT (r.code,p.code))
      FROM studio.kesplus_module_role r
      JOIN studio.kesplus_module_role_permission rp ON rp.role_id=r.id
      JOIN studio.kesplus_module_permission p ON p.id=rp.permission_id
      WHERE p.code IN ('studio:use','studio:create','studio:maintain')
    ) <> 4 THEN
    RAISE EXCEPTION '两类用户的业务权限不一致';
  END IF;

  IF (SELECT count(*) FROM studio.kesplus_module_restful) <> 21
    OR (SELECT count(*) FROM studio.kesplus_module_restful_permission) <> 21
    OR EXISTS (
      SELECT 1 FROM studio.kesplus_module_restful r
      LEFT JOIN studio.kesplus_module_restful_permission rp ON rp.restful_id=r.id
      LEFT JOIN studio.kesplus_module_permission p ON p.id=rp.permission_id
      LEFT JOIN kesplus_app.kesplus_sys_restful a ON a.id=r.id
      WHERE r.auth_status::text IS DISTINCT FROM '1'
        OR r.sql_content IS DISTINCT FROM a.sql_content
        OR r.full_path IS DISTINCT FROM a.full_path
        OR p.code IS DISTINCT FROM CASE
          WHEN r.full_path IN ('/studio/asset-save','/studio/asset-delete','/studio/template-save')
            AND r.method='POST' THEN 'studio:maintain'
          WHEN r.full_path IN ('/studio/job-create','/studio/job-complete','/studio/job-fail','/studio/favorite-set')
            AND r.method='POST' THEN 'studio:create'
          WHEN r.full_path='/studio/favorites' AND r.method='GET' THEN 'studio:create'
          WHEN r.full_path IN ('/studio/works','/studio/dashboard','/studio/template-stats',
             '/studio/assets','/studio/templates','/studio/jobs','/studio/tags','/studio/lineage',
             '/studio/events','/studio/asset-filter','/studio/asset-search','/studio/job-search',
             '/studio/template-options') AND r.method='GET' THEN 'studio:use'
          ELSE 'invalid' END
    ) OR (SELECT count(DISTINCT full_path) FROM studio.kesplus_module_restful) <> 21 THEN
    RAISE EXCEPTION '业务接口、权限绑定或应用登记不完整';
  END IF;

  IF EXISTS (
    SELECT 1 FROM studio.jobs j
    LEFT JOIN studio.works w ON w.job_id=j.id
    LEFT JOIN studio.works parent ON parent.id=j.parent_work_id
    LEFT JOIN studio.jobs source_job ON source_job.id=parent.job_id
    WHERE j.is_example IS DISTINCT FROM (j.owner_id IS NULL)
       OR ((j.status='succeeded') IS DISTINCT FROM (w.id IS NOT NULL))
       OR (w.id IS NOT NULL AND w.parent_work_id IS DISTINCT FROM j.parent_work_id)
       OR (j.parent_work_id IS NOT NULL AND (
          source_job.id IS NULL OR (NOT source_job.is_example AND source_job.owner_id IS DISTINCT FROM j.owner_id)
       ))
  ) THEN RAISE EXCEPTION '任务归属、父作品可见范围或完成状态不一致'; END IF;

  SELECT count(*) INTO expected_jobs FROM studio.jobs j WHERE j.is_example OR j.owner_id=who;
  SELECT count(*) INTO expected_works FROM studio.works w JOIN studio.jobs j ON w.job_id=j.id
    WHERE j.is_example OR j.owner_id=who;
  IF NOT EXISTS (SELECT 1 FROM studio.v_work_details WHERE is_example)
    OR (SELECT count(*) FROM studio.v_work_details) <> expected_works
    OR (SELECT count(*) FROM studio.search_jobs('{}'::jsonb)) <> expected_jobs
    OR (SELECT count(*) FROM studio.search_assets('{}'::jsonb)) <> (SELECT count(*) FROM studio.assets)
    OR EXISTS (
      SELECT 1 FROM studio.v_work_details d JOIN studio.jobs j ON d.job_id=j.id
      WHERE NOT j.is_example AND j.owner_id IS DISTINCT FROM who
    ) OR EXISTS (
      SELECT 1 FROM studio.search_jobs('{}'::jsonb) s JOIN studio.jobs j ON s.id=j.id
      WHERE NOT j.is_example AND j.owner_id IS DISTINCT FROM who
    ) THEN
    RAISE EXCEPTION '当前账号的任务、素材检索或作品可见范围有误';
  END IF;

  IF EXISTS (SELECT 1 FROM studio.favorites WHERE (asset_id IS NULL)=(template_id IS NULL))
    OR (SELECT count(*) FROM studio.v_asset_usage) <> (SELECT count(*) FROM studio.assets)
    OR (SELECT count(*) FROM studio.v_template_stats) <> (SELECT count(*) FROM studio.templates)
    OR EXISTS (
      SELECT 1 FROM studio.v_asset_usage s
      WHERE s.favorite_count<>(SELECT count(*) FROM studio.favorites f WHERE f.asset_id=s.id)
         OR s.use_count<>(SELECT count(*) FROM studio.jobs j WHERE j.asset_id=s.id AND NOT j.is_example)
         OR s.reuse_count<>(SELECT count(*)-count(DISTINCT owner_id)
                             FROM studio.jobs j WHERE j.asset_id=s.id AND NOT j.is_example)
    ) OR EXISTS (
      SELECT 1 FROM studio.v_template_stats s
      WHERE s.favorite_count<>(SELECT count(*) FROM studio.favorites f WHERE f.template_id=s.id)
         OR s.use_count<>(SELECT count(*) FROM studio.jobs j WHERE j.template_id=s.id AND NOT j.is_example)
         OR s.reuse_count<>(SELECT count(*)-count(DISTINCT owner_id)
                             FROM studio.jobs j WHERE j.template_id=s.id AND NOT j.is_example)
    ) THEN
    RAISE EXCEPTION '资源收藏、使用或复用次数与实际记录不符';
  END IF;
END;
$check$;
SELECT 'PASS' AS course_test;
ROLLBACK;
