import { MigrationInterface, QueryRunner } from "typeorm";

export class IngestPipeline1786730326379 implements MigrationInterface {
    name = 'IngestPipeline1786730326379'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "ingest_jobs" ("id" uuid NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "assetId" uuid NOT NULL, "stage" character varying(32) NOT NULL, "status" character varying(16) NOT NULL DEFAULT 'queued', "attempts" integer NOT NULL DEFAULT '0', "error" text, "pipelineVersion" character varying(16) NOT NULL, "promptVersion" character varying(16) NOT NULL, "llmLogS3Key" character varying(512), "startedAt" TIMESTAMP WITH TIME ZONE, "finishedAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_1620a944f000c66fb92eef84c11" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_ec951dcc28efc65f5a0b251e41" ON "ingest_jobs" ("assetId", "stage", "pipelineVersion", "promptVersion") `);
        await queryRunner.query(`CREATE TABLE "extraction_results" ("id" uuid NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "assetId" uuid NOT NULL, "buildingId" uuid NOT NULL, "type" character varying(32) NOT NULL, "payload" jsonb NOT NULL, "confidence" numeric(4,3), "schemaVersion" character varying(16) NOT NULL, "promptVersion" character varying(16) NOT NULL, "reviewStatus" character varying(16) NOT NULL DEFAULT 'pending_review', "findings" jsonb, CONSTRAINT "PK_f6ebf9c39b33c89700ffa07d6a3" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_003572711a2b596b499d8edcd1" ON "extraction_results" ("assetId", "type") `);
        await queryRunner.query(`CREATE INDEX "IDX_a628252b068b3c0054cc6d2e28" ON "extraction_results" ("buildingId", "reviewStatus") `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."IDX_a628252b068b3c0054cc6d2e28"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_003572711a2b596b499d8edcd1"`);
        await queryRunner.query(`DROP TABLE "extraction_results"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_ec951dcc28efc65f5a0b251e41"`);
        await queryRunner.query(`DROP TABLE "ingest_jobs"`);
    }

}
