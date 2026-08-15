import { MigrationInterface, QueryRunner } from "typeorm";

export class DocumentsRegistry1786738525262 implements MigrationInterface {
    name = 'DocumentsRegistry1786738525262'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "template_versions" ("id" uuid NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "templateId" uuid NOT NULL, "version" character varying(32) NOT NULL, "status" character varying(16) NOT NULL DEFAULT 'active', "s3Bundle" character varying(512) NOT NULL, "contextSchema" jsonb, "changelog" text, CONSTRAINT "PK_cfc439255ca2725f4102c554d41" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_82b24ba88d66215b55a5511a8f" ON "template_versions" ("templateId", "version") `);
        await queryRunner.query(`CREATE TABLE "document_templates" ("id" uuid NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "key" character varying(64) NOT NULL, "name" character varying(255) NOT NULL, "engine" character varying(32) NOT NULL DEFAULT 'docxtpl', CONSTRAINT "PK_0372838b7b7cd3571aef80466d1" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_b87adb0356ed3090298a6e2965" ON "document_templates" ("key") `);
        await queryRunner.query(`CREATE TABLE "document_jobs" ("id" uuid NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "buildingId" uuid NOT NULL, "templateVersionId" uuid, "datasetVersion" integer NOT NULL, "mode" character varying(16) NOT NULL, "renderKey" character varying(128) NOT NULL, "status" character varying(16) NOT NULL DEFAULT 'queued', "options" jsonb, "warnings" jsonb, "error" text, "idempotencyKey" character varying(128), CONSTRAINT "PK_e3211d87a85f3ee381f0fde756c" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_87f62d580e95286d339eff3050" ON "document_jobs" ("idempotencyKey") `);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_c0522bbad93d2abd300429e9cf" ON "document_jobs" ("renderKey") `);
        await queryRunner.query(`CREATE TABLE "document_artifacts" ("id" uuid NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "jobId" uuid NOT NULL, "type" character varying(8) NOT NULL, "s3Key" character varying(512) NOT NULL, "sha256" character varying(64) NOT NULL, "bytes" bigint NOT NULL, CONSTRAINT "PK_6ea999f3f85c7d641bfb096ff2e" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_2dff0cc7b61d34886d67d2ace7" ON "document_artifacts" ("jobId", "type") `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."IDX_2dff0cc7b61d34886d67d2ace7"`);
        await queryRunner.query(`DROP TABLE "document_artifacts"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_c0522bbad93d2abd300429e9cf"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_87f62d580e95286d339eff3050"`);
        await queryRunner.query(`DROP TABLE "document_jobs"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_b87adb0356ed3090298a6e2965"`);
        await queryRunner.query(`DROP TABLE "document_templates"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_82b24ba88d66215b55a5511a8f"`);
        await queryRunner.query(`DROP TABLE "template_versions"`);
    }

}
