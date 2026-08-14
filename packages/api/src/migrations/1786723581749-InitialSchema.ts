import { MigrationInterface, QueryRunner } from "typeorm";

export class InitialSchema1786723581749 implements MigrationInterface {
    name = 'InitialSchema1786723581749'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "permissions" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "code" character varying(96) NOT NULL, "description" character varying(240), CONSTRAINT "UQ_8dad765629e83229da6feda1c1d" UNIQUE ("code"), CONSTRAINT "PK_920331560282b8bd21bb02290df" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "roles" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "code" character varying(64) NOT NULL, "name" character varying(120) NOT NULL, CONSTRAINT "UQ_f6d54f95c31b73fb1bdd8e91d0c" UNIQUE ("code"), CONSTRAINT "PK_c1433d71a4838793a49dcad46ab" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "users" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "email" character varying(320) NOT NULL, "displayName" character varying(120), "passwordHash" character varying(255), CONSTRAINT "UQ_97672ac88f789774dd47f7c8be3" UNIQUE ("email"), CONSTRAINT "PK_a3ffb1c0c8416b9fc6f907b7433" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "sessions" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "userId" uuid NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "revokedAt" TIMESTAMP WITH TIME ZONE, "userAgent" character varying(255), "ip" character varying(64), "deviceName" character varying(255), "deviceId" character varying(64), CONSTRAINT "PK_3238ef96f18b355b671619111bc" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "idx_sessions_user_deviceId" ON "sessions" ("userId", "deviceId") `);
        await queryRunner.query(`CREATE INDEX "idx_sessions_userId" ON "sessions" ("userId") `);
        await queryRunner.query(`CREATE TABLE "addresses" ("id" uuid NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "region" character varying(120) NOT NULL, "city" character varying(120) NOT NULL, "street" character varying(160) NOT NULL, "house" character varying(40) NOT NULL, "oktmo" character varying(11) NOT NULL, "postalCode" character varying(12), CONSTRAINT "PK_745d8f43d3af10ab8247465e450" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_226ff4d3f1a01cac7ee1830a8f" ON "addresses" ("region", "city", "street", "house") `);
        await queryRunner.query(`CREATE TABLE "areas" ("id" uuid NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "buildingId" uuid NOT NULL, "totalArea" numeric(14,2) NOT NULL, "residentialArea" numeric(14,2) NOT NULL, "nonResidentialArea" numeric(14,2) NOT NULL DEFAULT '0', "commonArea" numeric(14,2) NOT NULL DEFAULT '0', "landArea" numeric(14,2) NOT NULL DEFAULT '0', CONSTRAINT "UQ_a587d92757ab3d725b8143eba9c" UNIQUE ("buildingId"), CONSTRAINT "REL_a587d92757ab3d725b8143eba9" UNIQUE ("buildingId"), CONSTRAINT "CHK_93014f5d5fd925260b182ddf72" CHECK ("landArea" >= 0), CONSTRAINT "CHK_7c9e3c4e81db04c9807de0d544" CHECK ("commonArea" >= 0), CONSTRAINT "CHK_a7c09875673e4431d04a1c1546" CHECK ("nonResidentialArea" >= 0), CONSTRAINT "CHK_df640d2e4bd246849ec7c4ae50" CHECK ("residentialArea" >= 0), CONSTRAINT "CHK_0fcf79862e9ac2c53c8f2be00a" CHECK ("totalArea" >= 0), CONSTRAINT "PK_5110493f6342f34c978c084d0d6" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "management_companies" ("id" uuid NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "name" character varying(180) NOT NULL, CONSTRAINT "PK_17e79aaf655172e1da46be3a993" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_5e8fce45c3866aa04f0b0307ca" ON "management_companies" ("name") `);
        await queryRunner.query(`CREATE TABLE "management_history" ("id" uuid NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "buildingId" uuid NOT NULL, "companyId" uuid NOT NULL, "startDate" date NOT NULL, "endDate" date, CONSTRAINT "CHK_7023c34f6c2418c55331366be1" CHECK ("endDate" IS NULL OR "endDate" >= "startDate"), CONSTRAINT "PK_242689e27b3ac30ec6fa18608e3" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_c47d8c397fd4ad2a14c1ff103a" ON "management_history" ("buildingId", "startDate") `);
        await queryRunner.query(`CREATE TABLE "structural_element_types" ("id" uuid NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "name" character varying(120) NOT NULL, CONSTRAINT "PK_e55829fc9ae0a089ec43ff50259" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_b9d7397a850f501a6ed3b8763f" ON "structural_element_types" ("name") `);
        await queryRunner.query(`CREATE TABLE "structure_details" ("id" uuid NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "structuralElementId" uuid NOT NULL, "parameterName" character varying(80) NOT NULL, "parameterValue" jsonb NOT NULL, CONSTRAINT "PK_6b7e72f4ab53e2cad6a70196e65" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_e8738b2037f63e720a629fe3ef" ON "structure_details" ("structuralElementId", "parameterName") `);
        await queryRunner.query(`CREATE TABLE "structural_elements" ("id" uuid NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "buildingId" uuid NOT NULL, "typeId" uuid NOT NULL, "elementType" character varying(120) NOT NULL, "material" character varying(160), "description" character varying(500), "wearPercent" numeric(5,2) NOT NULL, CONSTRAINT "CHK_e0c4a3c07cdb2401d73c363a32" CHECK ("wearPercent" >= 0 AND "wearPercent" <= 100), CONSTRAINT "PK_c903ab93866ab10d13ccc28ce0d" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_9b2d01458f892cc61f8b7579ad" ON "structural_elements" ("buildingId", "typeId") `);
        await queryRunner.query(`CREATE TABLE "buildings" ("id" uuid NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "addressId" uuid NOT NULL, "cadastralNumber" character varying(40) NOT NULL, "yearBuilt" integer NOT NULL, "yearCommissioned" integer NOT NULL, "floors" integer NOT NULL, "undergroundFloors" integer NOT NULL DEFAULT '0', "buildingType" character varying(120) NOT NULL, "series" character varying(64) NOT NULL, "isEmergency" boolean NOT NULL DEFAULT false, "conditionState" character varying(80) NOT NULL, "wearPercent" numeric(5,2) NOT NULL, "wearDate" date NOT NULL, "entrances" integer NOT NULL DEFAULT '0', "apartments" integer NOT NULL DEFAULT '0', "balconies" integer NOT NULL DEFAULT '0', "accessibleEnvironment" boolean NOT NULL DEFAULT false, "culturalHeritage" boolean NOT NULL DEFAULT false, "notes" character varying(120), CONSTRAINT "CHK_d193954e1903cdced58263bbc9" CHECK ("yearCommissioned" >= "yearBuilt"), CONSTRAINT "CHK_6392239fccc113128b20af009b" CHECK ("wearPercent" >= 0 AND "wearPercent" <= 100), CONSTRAINT "CHK_fcba855184c8824f227fcd25b4" CHECK ("balconies" >= 0), CONSTRAINT "CHK_47b89e2f8f4455a8b6d83e77ac" CHECK ("apartments" >= 0), CONSTRAINT "CHK_d22f230816ee044efa072b085d" CHECK ("entrances" >= 0), CONSTRAINT "CHK_7bfa69f5808ae352092baaec36" CHECK ("undergroundFloors" >= 0), CONSTRAINT "CHK_3662912c1046702e80d2b26458" CHECK ("floors" > 0), CONSTRAINT "CHK_00ed737bfce09fc8a7add450db" CHECK ("yearCommissioned" <= 2200), CONSTRAINT "CHK_9fbda481c879a9475a4fb3bf0b" CHECK ("yearCommissioned" >= 1800), CONSTRAINT "CHK_6dadee17955ad815411b859900" CHECK ("yearBuilt" <= 2200), CONSTRAINT "CHK_9a291c5d95cc74e901dcbd60fe" CHECK ("yearBuilt" >= 1800), CONSTRAINT "PK_bc65c1acce268c383e41a69003a" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_ce312253fb10aadfc7e2187a21" ON "buildings" ("cadastralNumber") `);
        await queryRunner.query(`CREATE TABLE "engineering_system_types" ("id" uuid NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "name" character varying(120) NOT NULL, CONSTRAINT "PK_b18059dbe8266c399a91056f85a" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_19e9bdb77965fa1cfc5aae3c69" ON "engineering_system_types" ("name") `);
        await queryRunner.query(`CREATE TABLE "engineering_systems" ("id" uuid NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "buildingId" uuid NOT NULL, "typeId" uuid NOT NULL, "systemType" character varying(120) NOT NULL, "material" character varying(120), "insulationMaterial" character varying(120), "inputsCount" integer NOT NULL DEFAULT '0', "wearPercent" numeric(5,2) NOT NULL, CONSTRAINT "CHK_287bfb39eb9cfdca827a67d227" CHECK ("wearPercent" >= 0 AND "wearPercent" <= 100), CONSTRAINT "CHK_e460e16e729201202f49c95c2d" CHECK ("inputsCount" >= 0), CONSTRAINT "PK_aa5c97974020e31bb0434463ac7" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_229b30bbbcd6a153b18f370fc9" ON "engineering_systems" ("buildingId", "typeId") `);
        await queryRunner.query(`CREATE TABLE "system_details" ("id" uuid NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "engineeringSystemId" uuid NOT NULL, "parameterName" character varying(80) NOT NULL, "parameterValue" jsonb NOT NULL, CONSTRAINT "PK_3cf095fc136646b8db38272d2ab" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_594901bd2054f1e21090702dc3" ON "system_details" ("engineeringSystemId", "parameterName") `);
        await queryRunner.query(`CREATE TABLE "role_permissions" ("roleId" uuid NOT NULL, "permissionId" uuid NOT NULL, CONSTRAINT "PK_d430a02aad006d8a70f3acd7d03" PRIMARY KEY ("roleId", "permissionId"))`);
        await queryRunner.query(`CREATE INDEX "IDX_b4599f8b8f548d35850afa2d12" ON "role_permissions" ("roleId") `);
        await queryRunner.query(`CREATE INDEX "IDX_06792d0c62ce6b0203c03643cd" ON "role_permissions" ("permissionId") `);
        await queryRunner.query(`CREATE TABLE "user_roles" ("userId" uuid NOT NULL, "roleId" uuid NOT NULL, CONSTRAINT "PK_88481b0c4ed9ada47e9fdd67475" PRIMARY KEY ("userId", "roleId"))`);
        await queryRunner.query(`CREATE INDEX "IDX_472b25323af01488f1f66a06b6" ON "user_roles" ("userId") `);
        await queryRunner.query(`CREATE INDEX "IDX_86033897c009fcca8b6505d6be" ON "user_roles" ("roleId") `);
        await queryRunner.query(`ALTER TABLE "sessions" ADD CONSTRAINT "FK_57de40bc620f456c7311aa3a1e6" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "areas" ADD CONSTRAINT "FK_a587d92757ab3d725b8143eba9c" FOREIGN KEY ("buildingId") REFERENCES "buildings"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "management_history" ADD CONSTRAINT "FK_f60630478f8bffea8a0c6359e99" FOREIGN KEY ("buildingId") REFERENCES "buildings"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "management_history" ADD CONSTRAINT "FK_9bb55cd8b8116b3a8e7081be55d" FOREIGN KEY ("companyId") REFERENCES "management_companies"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "structure_details" ADD CONSTRAINT "FK_1802eda1aebe75d3cb22951a5e4" FOREIGN KEY ("structuralElementId") REFERENCES "structural_elements"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "structural_elements" ADD CONSTRAINT "FK_7cc652680060672f97932c34cdb" FOREIGN KEY ("buildingId") REFERENCES "buildings"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "structural_elements" ADD CONSTRAINT "FK_34276a2fbaf3eee8f65b6cf26e1" FOREIGN KEY ("typeId") REFERENCES "structural_element_types"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "buildings" ADD CONSTRAINT "FK_6ec7d7a0afecd3ee13d5d2b5854" FOREIGN KEY ("addressId") REFERENCES "addresses"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "engineering_systems" ADD CONSTRAINT "FK_87acb2dbe8c51e366662ab13b03" FOREIGN KEY ("buildingId") REFERENCES "buildings"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "engineering_systems" ADD CONSTRAINT "FK_db76a998713fe9009e4ab82fe08" FOREIGN KEY ("typeId") REFERENCES "engineering_system_types"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "system_details" ADD CONSTRAINT "FK_8815967535f439e334a15c146ef" FOREIGN KEY ("engineeringSystemId") REFERENCES "engineering_systems"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "role_permissions" ADD CONSTRAINT "FK_b4599f8b8f548d35850afa2d12c" FOREIGN KEY ("roleId") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE`);
        await queryRunner.query(`ALTER TABLE "role_permissions" ADD CONSTRAINT "FK_06792d0c62ce6b0203c03643cdd" FOREIGN KEY ("permissionId") REFERENCES "permissions"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "user_roles" ADD CONSTRAINT "FK_472b25323af01488f1f66a06b67" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE`);
        await queryRunner.query(`ALTER TABLE "user_roles" ADD CONSTRAINT "FK_86033897c009fcca8b6505d6be2" FOREIGN KEY ("roleId") REFERENCES "roles"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "user_roles" DROP CONSTRAINT "FK_86033897c009fcca8b6505d6be2"`);
        await queryRunner.query(`ALTER TABLE "user_roles" DROP CONSTRAINT "FK_472b25323af01488f1f66a06b67"`);
        await queryRunner.query(`ALTER TABLE "role_permissions" DROP CONSTRAINT "FK_06792d0c62ce6b0203c03643cdd"`);
        await queryRunner.query(`ALTER TABLE "role_permissions" DROP CONSTRAINT "FK_b4599f8b8f548d35850afa2d12c"`);
        await queryRunner.query(`ALTER TABLE "system_details" DROP CONSTRAINT "FK_8815967535f439e334a15c146ef"`);
        await queryRunner.query(`ALTER TABLE "engineering_systems" DROP CONSTRAINT "FK_db76a998713fe9009e4ab82fe08"`);
        await queryRunner.query(`ALTER TABLE "engineering_systems" DROP CONSTRAINT "FK_87acb2dbe8c51e366662ab13b03"`);
        await queryRunner.query(`ALTER TABLE "buildings" DROP CONSTRAINT "FK_6ec7d7a0afecd3ee13d5d2b5854"`);
        await queryRunner.query(`ALTER TABLE "structural_elements" DROP CONSTRAINT "FK_34276a2fbaf3eee8f65b6cf26e1"`);
        await queryRunner.query(`ALTER TABLE "structural_elements" DROP CONSTRAINT "FK_7cc652680060672f97932c34cdb"`);
        await queryRunner.query(`ALTER TABLE "structure_details" DROP CONSTRAINT "FK_1802eda1aebe75d3cb22951a5e4"`);
        await queryRunner.query(`ALTER TABLE "management_history" DROP CONSTRAINT "FK_9bb55cd8b8116b3a8e7081be55d"`);
        await queryRunner.query(`ALTER TABLE "management_history" DROP CONSTRAINT "FK_f60630478f8bffea8a0c6359e99"`);
        await queryRunner.query(`ALTER TABLE "areas" DROP CONSTRAINT "FK_a587d92757ab3d725b8143eba9c"`);
        await queryRunner.query(`ALTER TABLE "sessions" DROP CONSTRAINT "FK_57de40bc620f456c7311aa3a1e6"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_86033897c009fcca8b6505d6be"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_472b25323af01488f1f66a06b6"`);
        await queryRunner.query(`DROP TABLE "user_roles"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_06792d0c62ce6b0203c03643cd"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_b4599f8b8f548d35850afa2d12"`);
        await queryRunner.query(`DROP TABLE "role_permissions"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_594901bd2054f1e21090702dc3"`);
        await queryRunner.query(`DROP TABLE "system_details"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_229b30bbbcd6a153b18f370fc9"`);
        await queryRunner.query(`DROP TABLE "engineering_systems"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_19e9bdb77965fa1cfc5aae3c69"`);
        await queryRunner.query(`DROP TABLE "engineering_system_types"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_ce312253fb10aadfc7e2187a21"`);
        await queryRunner.query(`DROP TABLE "buildings"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_9b2d01458f892cc61f8b7579ad"`);
        await queryRunner.query(`DROP TABLE "structural_elements"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_e8738b2037f63e720a629fe3ef"`);
        await queryRunner.query(`DROP TABLE "structure_details"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_b9d7397a850f501a6ed3b8763f"`);
        await queryRunner.query(`DROP TABLE "structural_element_types"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_c47d8c397fd4ad2a14c1ff103a"`);
        await queryRunner.query(`DROP TABLE "management_history"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_5e8fce45c3866aa04f0b0307ca"`);
        await queryRunner.query(`DROP TABLE "management_companies"`);
        await queryRunner.query(`DROP TABLE "areas"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_226ff4d3f1a01cac7ee1830a8f"`);
        await queryRunner.query(`DROP TABLE "addresses"`);
        await queryRunner.query(`DROP INDEX "public"."idx_sessions_userId"`);
        await queryRunner.query(`DROP INDEX "public"."idx_sessions_user_deviceId"`);
        await queryRunner.query(`DROP TABLE "sessions"`);
        await queryRunner.query(`DROP TABLE "users"`);
        await queryRunner.query(`DROP TABLE "roles"`);
        await queryRunner.query(`DROP TABLE "permissions"`);
    }

}
