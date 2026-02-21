//SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./DeployHelpers.s.sol";
import { CommitteeDraw } from "../contracts/CommitteeDraw.sol";

contract DeployCommitteeDraw is ScaffoldETHDeploy {
    function run() external ScaffoldEthDeployerRunner {
        // Read imageId from env; default to bytes32(0) for demo when prover hasn't run yet.
        bytes32 imageId = vm.envOr("IMAGE_ID", bytes32(0));

        CommitteeDraw draw = new CommitteeDraw(imageId);

        console.log("CommitteeDraw deployed at:", address(draw));
        console.log("imageId:", vm.toString(imageId));
        console.log("verifier:", address(draw.verifier()));

        deployments.push(Deployment({ name: "CommitteeDraw", addr: address(draw) }));
    }
}
